"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { BoqItem, BoqSection } from "@/types/database";

// Server Supabase client type, derived so we don't depend on the supabase-js
// package being a direct import.
type DbClient = ReturnType<typeof createClient>;
import {
  createBoqSchema,
  updateBoqHeaderSchema,
  addSectionSchema,
  deleteSectionSchema,
  addItemSchema,
  deleteItemSchema,
  deleteBoqSchema,
  saveBoqSchema,
  BOQ_TYPE_LABELS,
  type BoqType,
} from "@/lib/validations/boq";
import { createNotification } from "@/lib/notifications";

// Editing is internal-only (admin/sr/jr). RLS (can_edit_boq = is_internal AND
// has_project_access) is the real boundary; these role re-checks are
// defence-in-depth so the wrong role gets a clean message, not a 500. Money
// columns are GENERATED in the DB — never sent from here (CLAUDE.md §6, §10).
const CAN_EDIT = ["admin", "sr_architect", "jr_architect"] as const;

export type ActionResult = { ok: true } | { ok: false; error: string };
type CreateResult = { ok: true; id: string } | { ok: false; error: string };

// Headline + per-section totals, refreshed from the DB (source of truth) after a
// structural change so the editor can reconcile its live preview.
export type BoqTotals = {
  subtotal: number;
  total_gst: number;
  grand_total: number;
  sections: { id: string; section_total: number }[];
};

const ITEM_COLUMNS =
  "id, boq_id, section_id, library_item_id, item_code, item_name, unit, quantity, architect_rate, gst_percent, length, width, short_description, detailed_description, display_order, remarks, amount, gst_amount, total_with_gst, created_at, updated_at";

const SECTION_COLUMNS =
  "id, boq_id, section_type, section_name, display_order, section_total, created_at, updated_at";

function friendly(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("row-level") || m.includes("policy") || m.includes("permission")) {
    return "You don't have permission to do that.";
  }
  if (m.includes("check constraint")) {
    return "Some values aren't allowed. Please review the row.";
  }
  if (m.includes("foreign key")) {
    return "That reference is no longer valid. Please refresh and try again.";
  }
  return "Something went wrong. Please try again.";
}

// Re-fetch the DB's authoritative totals for a BOQ.
async function fetchTotals(
  supabase: DbClient,
  boqId: string,
): Promise<BoqTotals> {
  const [{ data: boq }, { data: sections }] = await Promise.all([
    supabase
      .from("boqs")
      .select("subtotal, total_gst, grand_total")
      .eq("id", boqId)
      .maybeSingle(),
    supabase
      .from("boq_sections")
      .select("id, section_total")
      .eq("boq_id", boqId),
  ]);
  return {
    subtotal: boq?.subtotal ?? 0,
    total_gst: boq?.total_gst ?? 0,
    grand_total: boq?.grand_total ?? 0,
    sections: (sections as { id: string; section_total: number }[] | null) ?? [],
  };
}

// Confirm the BOQ exists, is visible to this user, and is still editable. A BOQ
// can be edited while drafting or while a revision is back in the author's hands
// (revision_required / client_revision); every other status is locked
// (CLAUDE.md §9 state machine).
const EDITABLE_STATUSES = ["draft", "revision_required", "client_revision"];
async function loadEditableBoq(
  supabase: DbClient,
  boqId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data } = await supabase
    .from("boqs")
    .select("id, status")
    .eq("id", boqId)
    .maybeSingle();
  if (!data) return { ok: false, error: "You don't have access to this BOQ." };
  if (!EDITABLE_STATUSES.includes(data.status as string)) {
    return { ok: false, error: "This BOQ is locked and can no longer be edited." };
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// CREATE BOQ — boq_number is auto-generated (BOQ-YYYY-NNN trigger). created_by
// must be the caller (RLS with_check), status defaults to draft.
// ---------------------------------------------------------------------------
export async function createBoqAction(input: unknown): Promise<CreateResult> {
  const { userId } = await requireRole([...CAN_EDIT]);

  const parsed = createBoqSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const supabase = createClient();
  const { data, error } = await supabase
    .from("boqs")
    .insert({ ...parsed.data, created_by: userId })
    .select("id")
    .single();

  if (error || !data) {
    return { ok: false, error: friendly(error?.message ?? "create failed") };
  }

  const sectionType = BOQ_TYPE_LABELS[parsed.data.boq_type as BoqType] ?? "Other";
  await supabase.from("boq_sections").insert({
    boq_id: data.id,
    section_type: sectionType,
    section_name: sectionType,
    display_order: 0,
  });

  // Notify the project's Sr. Architect when a Jr. Architect creates a BOQ.
  const [{ data: creator }, { data: project }] = await Promise.all([
    supabase.from("profiles").select("full_name, role").eq("id", userId).maybeSingle(),
    supabase
      .from("projects")
      .select("project_name, sr_architect_id")
      .eq("id", parsed.data.project_id)
      .maybeSingle(),
  ]);

  if (
    creator?.role === "jr_architect" &&
    project?.sr_architect_id &&
    project.sr_architect_id !== userId
  ) {
    await createNotification({
      userId: project.sr_architect_id,
      type: "project_update",
      title: `New BOQ created in ${project.project_name ?? "your project"}`,
      message: `${creator.full_name ?? "A team member"} created a new BOQ: ${parsed.data.title}.`,
      referenceId: data.id,
      referenceType: "boq",
    });
  }

  revalidatePath("/boqs");
  return { ok: true, id: data.id };
}

// ---------------------------------------------------------------------------
// UPDATE HEADER — title/description/client/terms/validity while drafting.
// ---------------------------------------------------------------------------
export async function updateBoqHeaderAction(input: unknown): Promise<ActionResult> {
  await requireRole([...CAN_EDIT]);

  const parsed = updateBoqHeaderSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { id, ...fields } = parsed.data;

  const supabase = createClient();
  const editable = await loadEditableBoq(supabase, id);
  if (!editable.ok) return editable;

  const { data, error } = await supabase
    .from("boqs")
    .update(fields)
    .eq("id", id)
    .select("id");

  if (error) return { ok: false, error: friendly(error.message) };
  if (!data || data.length === 0) {
    return { ok: false, error: "You don't have permission to edit this BOQ." };
  }

  revalidatePath(`/boqs/${id}`);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// ADD SECTION
// ---------------------------------------------------------------------------
export async function addSectionAction(
  input: unknown,
): Promise<{ ok: true; section: BoqSection } | { ok: false; error: string }> {
  await requireRole([...CAN_EDIT]);

  const parsed = addSectionSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { boq_id, ...fields } = parsed.data;

  const supabase = createClient();
  const editable = await loadEditableBoq(supabase, boq_id);
  if (!editable.ok) return editable;

  const { data, error } = await supabase
    .from("boq_sections")
    .insert({ boq_id, ...fields, display_order: fields.display_order ?? 0 })
    .select(SECTION_COLUMNS)
    .single();

  if (error || !data) {
    return { ok: false, error: friendly(error?.message ?? "insert failed") };
  }

  revalidatePath(`/boqs/${boq_id}`);
  return { ok: true, section: data as BoqSection };
}

// ---------------------------------------------------------------------------
// DELETE SECTION — cascades to its items; returns refreshed totals.
// ---------------------------------------------------------------------------
export async function deleteSectionAction(
  input: unknown,
): Promise<{ ok: true; totals: BoqTotals } | { ok: false; error: string }> {
  await requireRole([...CAN_EDIT]);

  const parsed = deleteSectionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const { id, boq_id } = parsed.data;

  const supabase = createClient();
  const editable = await loadEditableBoq(supabase, boq_id);
  if (!editable.ok) return editable;

  const { data, error } = await supabase
    .from("boq_sections")
    .delete()
    .eq("id", id)
    .eq("boq_id", boq_id)
    .select("id");

  if (error) return { ok: false, error: friendly(error.message) };
  if (!data || data.length === 0) {
    return { ok: false, error: "You don't have permission to do that." };
  }

  const totals = await fetchTotals(supabase, boq_id);
  revalidatePath(`/boqs/${boq_id}`);
  return { ok: true, totals };
}

// ---------------------------------------------------------------------------
// ADD ITEM — used for both a blank row and a library import (the client
// pre-fills fields from the library item, then calls this). Generated money
// columns are computed by the DB and returned on the row.
// ---------------------------------------------------------------------------
export async function addItemAction(
  input: unknown,
): Promise<
  { ok: true; item: BoqItem; totals: BoqTotals } | { ok: false; error: string }
> {
  await requireRole([...CAN_EDIT]);

  const parsed = addItemSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { boq_id, ...fields } = parsed.data;

  const supabase = createClient();
  const editable = await loadEditableBoq(supabase, boq_id);
  if (!editable.ok) return editable;

  const { data, error } = await supabase
    .from("boq_items")
    .insert({ boq_id, ...fields, display_order: fields.display_order ?? 0 })
    .select(ITEM_COLUMNS)
    .single();

  if (error || !data) {
    return { ok: false, error: friendly(error?.message ?? "insert failed") };
  }

  const totals = await fetchTotals(supabase, boq_id);
  revalidatePath(`/boqs/${boq_id}`);
  return { ok: true, item: data as BoqItem, totals };
}

// ---------------------------------------------------------------------------
// DELETE ITEM — returns refreshed totals.
// ---------------------------------------------------------------------------
export async function deleteItemAction(
  input: unknown,
): Promise<{ ok: true; totals: BoqTotals } | { ok: false; error: string }> {
  await requireRole([...CAN_EDIT]);

  const parsed = deleteItemSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const { id, boq_id } = parsed.data;

  const supabase = createClient();
  const editable = await loadEditableBoq(supabase, boq_id);
  if (!editable.ok) return editable;

  const { data, error } = await supabase
    .from("boq_items")
    .delete()
    .eq("id", id)
    .eq("boq_id", boq_id)
    .select("id");

  if (error) return { ok: false, error: friendly(error.message) };
  if (!data || data.length === 0) {
    return { ok: false, error: "You don't have permission to do that." };
  }

  const totals = await fetchTotals(supabase, boq_id);
  revalidatePath(`/boqs/${boq_id}`);
  return { ok: true, totals };
}

// ---------------------------------------------------------------------------
// DELETE BOQ — only draft BOQs with no linked tenders can be deleted.
// ---------------------------------------------------------------------------
export async function deleteBoqAction(
  input: unknown,
): Promise<ActionResult> {
  await requireRole([...CAN_EDIT]);

  const parsed = deleteBoqSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const { id } = parsed.data;

  const supabase = createClient();

  const { data: boq } = await supabase
    .from("boqs")
    .select("id, status")
    .eq("id", id)
    .maybeSingle();

  if (!boq) return { ok: false, error: "You don't have access to this BOQ." };
  if (boq.status !== "draft") {
    return { ok: false, error: "Only draft BOQs can be deleted." };
  }

  const { count } = await supabase
    .from("tenders")
    .select("id", { count: "exact", head: true })
    .eq("boq_id", id);

  if (count && count > 0) {
    return { ok: false, error: "This BOQ has linked tenders and cannot be deleted." };
  }

  const { data, error } = await supabase
    .from("boqs")
    .delete()
    .eq("id", id)
    .eq("status", "draft")
    .select("id");

  if (error) return { ok: false, error: friendly(error.message) };
  if (!data || data.length === 0) {
    return { ok: false, error: "You don't have permission to delete this BOQ." };
  }

  revalidatePath("/boqs");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// BULK SAVE (autosave + manual Save) — updates the header and every existing
// section/item by id. Rows are created up-front via add* actions, so this only
// UPDATEs; it never inserts/deletes. Returns the DB's authoritative money
// columns so the editor can replace its preview values with the real ones.
// ---------------------------------------------------------------------------
export async function saveBoqAction(
  input: unknown,
): Promise<
  | { ok: true; items: Pick<BoqItem, "id" | "amount" | "gst_amount" | "total_with_gst">[]; totals: BoqTotals }
  | { ok: false; error: string }
> {
  await requireRole([...CAN_EDIT]);

  const parsed = saveBoqSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { boq_id, header, sections, items } = parsed.data;

  const supabase = createClient();
  const editable = await loadEditableBoq(supabase, boq_id);
  if (!editable.ok) return editable;

  // Header.
  {
    const { error } = await supabase.from("boqs").update(header).eq("id", boq_id);
    if (error) return { ok: false, error: friendly(error.message) };
  }

  // Sections (scoped to this BOQ so a stray id can't touch another BOQ).
  for (const s of sections) {
    const { id, ...fields } = s;
    const { error } = await supabase
      .from("boq_sections")
      .update(fields)
      .eq("id", id)
      .eq("boq_id", boq_id);
    if (error) return { ok: false, error: friendly(error.message) };
  }

  // Items.
  for (const it of items) {
    const { id, display_order, ...fields } = it;
    const { error } = await supabase
      .from("boq_items")
      .update({ ...fields, display_order: display_order ?? 0 })
      .eq("id", id)
      .eq("boq_id", boq_id);
    if (error) return { ok: false, error: friendly(error.message) };
  }

  // Return authoritative generated values.
  const { data: freshItems } = await supabase
    .from("boq_items")
    .select("id, amount, gst_amount, total_with_gst")
    .eq("boq_id", boq_id);

  const totals = await fetchTotals(supabase, boq_id);
  revalidatePath(`/boqs/${boq_id}`);
  return {
    ok: true,
    items:
      (freshItems as Pick<
        BoqItem,
        "id" | "amount" | "gst_amount" | "total_with_gst"
      >[] | null) ?? [],
    totals,
  };
}
