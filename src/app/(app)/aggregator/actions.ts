"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  createAggregationSchema,
  renameAggregationSchema,
  deleteAggregationSchema,
  setAggregationBoqsSchema,
} from "@/lib/validations/aggregation";

// =============================================================================
// BOQ Aggregator actions (Step 9). Internal tool — admin/sr/jr with project
// access. RLS (is_internal AND has_project_access, migration 6) is the real
// boundary; these role re-checks give the wrong role a clean message. The
// aggregator never touches money — it reads BOQ totals (DB-maintained) only.
// =============================================================================

const CAN_USE = ["admin", "sr_architect", "jr_architect"] as const;

export type ActionResult = { ok: true } | { ok: false; error: string };
type CreateResult = { ok: true; id: string } | { ok: false; error: string };

function friendly(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("row-level") || m.includes("policy") || m.includes("permission")) {
    return "You don't have permission to do that.";
  }
  return "Something went wrong. Please try again.";
}

// ---------------------------------------------------------------------------
// CREATE — a named aggregation under a project the user can access.
// ---------------------------------------------------------------------------
export async function createAggregationAction(input: unknown): Promise<CreateResult> {
  const { userId } = await requireRole([...CAN_USE]);

  const parsed = createAggregationSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { project_id, aggregation_name } = parsed.data;

  const supabase = createClient();
  const { data, error } = await supabase
    .from("boq_aggregations")
    .insert({ project_id, aggregation_name, created_by: userId })
    .select("id")
    .maybeSingle();

  if (error) return { ok: false, error: friendly(error.message) };
  if (!data) {
    return {
      ok: false,
      error: "You don't have access to that project.",
    };
  }

  revalidatePath("/aggregator");
  return { ok: true, id: (data as { id: string }).id };
}

// ---------------------------------------------------------------------------
// RENAME
// ---------------------------------------------------------------------------
export async function renameAggregationAction(input: unknown): Promise<ActionResult> {
  await requireRole([...CAN_USE]);

  const parsed = renameAggregationSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { id, aggregation_name } = parsed.data;

  const supabase = createClient();
  const { data, error } = await supabase
    .from("boq_aggregations")
    .update({ aggregation_name })
    .eq("id", id)
    .select("id");

  if (error) return { ok: false, error: friendly(error.message) };
  if (!data || data.length === 0) {
    return { ok: false, error: "You don't have permission to rename this." };
  }

  revalidatePath("/aggregator");
  revalidatePath(`/aggregator/${id}`);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// DELETE — cascades to membership rows (FK on delete cascade).
// ---------------------------------------------------------------------------
export async function deleteAggregationAction(input: unknown): Promise<ActionResult> {
  await requireRole([...CAN_USE]);

  const parsed = deleteAggregationSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const { id } = parsed.data;

  const supabase = createClient();
  const { data, error } = await supabase
    .from("boq_aggregations")
    .delete()
    .eq("id", id)
    .select("id");

  if (error) return { ok: false, error: friendly(error.message) };
  if (!data || data.length === 0) {
    return { ok: false, error: "You don't have permission to delete this." };
  }

  revalidatePath("/aggregator");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// SET BOQS — reconcile the aggregation's membership to the supplied selection.
// Only BOQs in the SAME project (and visible to the user) may be added — RLS
// gates the writes, and we also filter against the project to be explicit. Rows
// are stored included=true; deselecting removes the row.
// ---------------------------------------------------------------------------
export async function setAggregationBoqsAction(input: unknown): Promise<ActionResult> {
  await requireRole([...CAN_USE]);

  const parsed = setAggregationBoqsSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { aggregation_id, boq_ids } = parsed.data;

  const supabase = createClient();

  // Confirm access + get the aggregation's project.
  const { data: agg } = await supabase
    .from("boq_aggregations")
    .select("id, project_id")
    .eq("id", aggregation_id)
    .maybeSingle();
  if (!agg) {
    return { ok: false, error: "You don't have access to this aggregation." };
  }
  const projectId = (agg as { project_id: string }).project_id;

  // Keep only BOQs that belong to this project and are visible to the user.
  const wanted = new Set(boq_ids);
  let validIds: string[] = [];
  if (wanted.size > 0) {
    const { data: boqRows } = await supabase
      .from("boqs")
      .select("id")
      .eq("project_id", projectId)
      .in("id", [...wanted]);
    validIds = ((boqRows as { id: string }[] | null) ?? []).map((r) => r.id);
  }
  const target = new Set(validIds);

  // Current membership.
  const { data: existingRows } = await supabase
    .from("boq_aggregation_items")
    .select("id, boq_id")
    .eq("aggregation_id", aggregation_id);
  const existing = (existingRows as { id: string; boq_id: string | null }[] | null) ?? [];

  const existingBoqIds = new Set(
    existing.map((r) => r.boq_id).filter((id): id is string => !!id),
  );

  // Remove rows no longer selected (and any orphaned null-boq links).
  const toDeleteIds = existing
    .filter((r) => !r.boq_id || !target.has(r.boq_id))
    .map((r) => r.id);
  if (toDeleteIds.length > 0) {
    const { error } = await supabase
      .from("boq_aggregation_items")
      .delete()
      .in("id", toDeleteIds);
    if (error) return { ok: false, error: friendly(error.message) };
  }

  // Add newly selected BOQs.
  const toInsert = [...target]
    .filter((id) => !existingBoqIds.has(id))
    .map((boq_id) => ({ aggregation_id, boq_id, included: true }));
  if (toInsert.length > 0) {
    const { error } = await supabase
      .from("boq_aggregation_items")
      .insert(toInsert);
    if (error) return { ok: false, error: friendly(error.message) };
  }

  revalidatePath(`/aggregator/${aggregation_id}`);
  revalidatePath("/aggregator");
  return { ok: true };
}
