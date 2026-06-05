"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  createNotification,
  notifyBoqDispatched,
} from "@/lib/notifications";
import {
  submitBoqSchema,
  dispatchBoqSchema,
  returnBoqSchema,
  type BoqStatus,
} from "@/lib/validations/boq";

// =============================================================================
// BOQ workflow state machine (CLAUDE.md §7), internal half.
//   jr/sr/admin : draft → internal_review                 (submit; writes version)
//   sr/admin    : internal_review|revision_required → client_dispatched (dispatch)
//   sr/admin    : internal_review|revision_required → draft (reject / re-open)
// The client transitions (approve → finalized, request revision) live in the
// client portal (Step 8). RLS (`boqs_update_internal` = can_edit_boq) is the real
// boundary; these actions additionally enforce role + the exact source status,
// because can_edit_boq is status-agnostic. Version snapshots fire automatically
// via the DB trigger on entry into internal_review/finalized (migration 5).
// =============================================================================

const CAN_SUBMIT = ["admin", "sr_architect", "jr_architect"] as const;
const CAN_REVIEW = ["admin", "sr_architect"] as const;

export type ActionResult =
  | { ok: true; status: BoqStatus }
  | { ok: false; error: string };

type DbClient = ReturnType<typeof createClient>;

function friendly(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("row-level") || m.includes("policy") || m.includes("permission")) {
    return "You don't have permission to do that.";
  }
  return "Something went wrong. Please try again.";
}

type LoadedBoq = {
  id: string;
  status: BoqStatus;
  project_id: string;
  created_by: string;
  boq_number: string | null;
  title: string;
  revision_count: number;
  client_email: string | null;
  client_name: string | null;
  validity_days: number | null;
};

// Fetch the BOQ (RLS-scoped: no row => no access). Used by every transition.
async function loadBoq(
  supabase: DbClient,
  boqId: string,
): Promise<{ ok: true; boq: LoadedBoq } | { ok: false; error: string }> {
  const { data } = await supabase
    .from("boqs")
    .select(
      "id, status, project_id, created_by, boq_number, title, revision_count, client_email, client_name, validity_days",
    )
    .eq("id", boqId)
    .maybeSingle();
  if (!data) return { ok: false, error: "You don't have access to this BOQ." };
  return { ok: true, boq: data as LoadedBoq };
}

// ---------------------------------------------------------------------------
// SUBMIT FOR REVIEW — draft → internal_review. Requires at least one section
// and one item (an empty BOQ can't be reviewed). The version snapshot is written
// by the DB trigger on this transition.
// ---------------------------------------------------------------------------
export async function submitBoqForReviewAction(input: unknown): Promise<ActionResult> {
  const { userId } = await requireRole([...CAN_SUBMIT]);

  const parsed = submitBoqSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const { boq_id } = parsed.data;

  const supabase = createClient();
  const loaded = await loadBoq(supabase, boq_id);
  if (!loaded.ok) return loaded;
  const boq = loaded.boq;

  if (boq.status !== "draft") {
    return { ok: false, error: "Only a draft BOQ can be submitted for review." };
  }

  // Must have content. Count items (an item implies a section).
  const { count } = await supabase
    .from("boq_items")
    .select("id", { count: "exact", head: true })
    .eq("boq_id", boq_id);
  if (!count || count === 0) {
    return {
      ok: false,
      error: "Add at least one section and item before submitting for review.",
    };
  }

  const { data, error } = await supabase
    .from("boqs")
    .update({ status: "internal_review" })
    .eq("id", boq_id)
    .eq("status", "draft") // guard against a concurrent transition
    .select("id");

  if (error) return { ok: false, error: friendly(error.message) };
  if (!data || data.length === 0) {
    return { ok: false, error: "You don't have permission to submit this BOQ." };
  }

  // In-app heads-up to the project's Sr Architect (no email — not in §8).
  const { data: project } = await supabase
    .from("projects")
    .select("sr_architect_id, name")
    .eq("id", boq.project_id)
    .maybeSingle();
  const srId = (project as { sr_architect_id: string | null } | null)?.sr_architect_id;
  if (srId && srId !== userId) {
    await createNotification({
      userId: srId,
      type: "boq_submitted",
      title: `BOQ awaiting your review — ${boq.boq_number ?? boq.title}`,
      message: `${(project as { name: string }).name}: a BOQ has been submitted for internal review.`,
      referenceId: boq_id,
      referenceType: "boq",
    });
  }

  revalidatePath(`/boqs/${boq_id}`);
  revalidatePath("/boqs");
  return { ok: true, status: "internal_review" };
}

// ---------------------------------------------------------------------------
// DISPATCH TO CLIENT — internal_review|revision_required → client_dispatched.
// Sr/Admin only. Stamps reviewer + dispatch date + client identity, then emails
// the client (trigger #1). Re-dispatch after a revision is the same action.
// ---------------------------------------------------------------------------
export async function dispatchBoqAction(input: unknown): Promise<ActionResult> {
  const { userId } = await requireRole([...CAN_REVIEW]);

  const parsed = dispatchBoqSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { boq_id, client_name, client_email, validity_days, message } = parsed.data;

  const supabase = createClient();
  const loaded = await loadBoq(supabase, boq_id);
  if (!loaded.ok) return loaded;
  const boq = loaded.boq;

  if (boq.status !== "internal_review" && boq.status !== "revision_required") {
    return {
      ok: false,
      error: "This BOQ isn't ready to dispatch. It must be under internal review.",
    };
  }

  const { data, error } = await supabase
    .from("boqs")
    .update({
      status: "client_dispatched",
      reviewed_by: userId,
      dispatch_date: new Date().toISOString(),
      client_name,
      client_email,
      validity_days: validity_days ?? boq.validity_days,
    })
    .eq("id", boq_id)
    .in("status", ["internal_review", "revision_required"])
    .select("id");

  if (error) return { ok: false, error: friendly(error.message) };
  if (!data || data.length === 0) {
    return { ok: false, error: "You don't have permission to dispatch this BOQ." };
  }

  const { data: project } = await supabase
    .from("projects")
    .select("name")
    .eq("id", boq.project_id)
    .maybeSingle();

  await notifyBoqDispatched({
    boqId: boq_id,
    boqNumber: boq.boq_number,
    title: boq.title,
    projectName: (project as { name: string } | null)?.name ?? "Project",
    clientEmail: client_email,
    clientName: client_name,
    validityDays: validity_days ?? boq.validity_days,
    message,
  });

  revalidatePath(`/boqs/${boq_id}`);
  revalidatePath("/boqs");
  return { ok: true, status: "client_dispatched" };
}

// ---------------------------------------------------------------------------
// RETURN TO DRAFT — internal_review|revision_required → draft. Sr/Admin only.
// From internal_review this is a rejection (revision_count++); from
// revision_required it's re-opening for edits after a client change request.
// A note is always recorded in boq_revision_notes and sent to the creator.
// ---------------------------------------------------------------------------
export async function returnBoqToDraftAction(input: unknown): Promise<ActionResult> {
  const { userId } = await requireRole([...CAN_REVIEW]);

  const parsed = returnBoqSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { boq_id, note } = parsed.data;

  const supabase = createClient();
  const loaded = await loadBoq(supabase, boq_id);
  if (!loaded.ok) return loaded;
  const boq = loaded.boq;

  if (boq.status !== "internal_review" && boq.status !== "revision_required") {
    return {
      ok: false,
      error: "This BOQ can't be sent back from its current state.",
    };
  }

  // A rejection from internal_review counts as a new revision cycle.
  const isRejection = boq.status === "internal_review";
  const updateFields: Record<string, unknown> = { status: "draft" };
  if (isRejection) updateFields.revision_count = boq.revision_count + 1;

  const { data, error } = await supabase
    .from("boqs")
    .update(updateFields)
    .eq("id", boq_id)
    .in("status", ["internal_review", "revision_required"])
    .select("id");

  if (error) return { ok: false, error: friendly(error.message) };
  if (!data || data.length === 0) {
    return { ok: false, error: "You don't have permission to do that." };
  }

  // Record the note against the latest version (best-effort; RLS insert requires
  // can_edit_boq + created_by = self, both true for the reviewing Sr/Admin).
  const { data: latest } = await supabase
    .from("boq_versions")
    .select("version_number")
    .eq("boq_id", boq_id)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  await supabase.from("boq_revision_notes").insert({
    boq_id,
    version_number: (latest as { version_number: number } | null)?.version_number ?? null,
    note_text: note,
    created_by: userId,
  });

  // Notify the BOQ's creator (the Jr who drafted it) — in-app, no email (§8).
  if (boq.created_by && boq.created_by !== userId) {
    await createNotification({
      userId: boq.created_by,
      type: "boq_returned",
      title: `Changes requested — ${boq.boq_number ?? boq.title}`,
      message: note,
      referenceId: boq_id,
      referenceType: "boq",
    });
  }

  revalidatePath(`/boqs/${boq_id}`);
  revalidatePath("/boqs");
  return { ok: true, status: "draft" };
}
