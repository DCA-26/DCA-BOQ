"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  createNotification,
  notifyBoqDispatched,
} from "@/lib/notifications";
import { recordApproval } from "@/lib/audit";
import {
  submitBoqSchema,
  srApproveBoqSchema,
  requestBoqRevisionSchema,
  dispatchBoqSchema,
  type BoqStatus,
} from "@/lib/validations/boq";

// =============================================================================
// BOQ workflow state machine (CLAUDE.md §9), internal half.
//   jr/sr/admin : draft → pending_sr_review                       (submit; v1+)
//                 revision_required|client_revision → pending_sr_review (resubmit)
//   sr/admin    : pending_sr_review → sr_approved                 (approve)
//                 pending_sr_review → revision_required            (request revision)
//                 sr_approved → client_review                      (send to client)
// The client transitions (approve → client_approved, request revision →
// client_revision) live in the client portal. RLS (`boqs_update_internal` =
// can_edit_boq) is the real boundary; these actions additionally enforce role +
// the exact source status, because can_edit_boq is status-agnostic. Version
// snapshots fire automatically via the DB trigger on entry into
// pending_sr_review / client_approved (migration 15).
// =============================================================================

const CAN_SUBMIT = ["admin", "sr_architect", "jr_architect"] as const;
const CAN_REVIEW = ["admin", "sr_architect"] as const;

// Statuses a Jr/Sr can (re)submit from.
const RESUBMITTABLE: BoqStatus[] = ["draft", "revision_required", "client_revision"];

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

async function projectName(supabase: DbClient, projectId: string): Promise<string> {
  const { data } = await supabase
    .from("projects")
    .select("name")
    .eq("id", projectId)
    .maybeSingle();
  return (data as { name: string } | null)?.name ?? "Project";
}

// ---------------------------------------------------------------------------
// SUBMIT / RESUBMIT FOR REVIEW — draft|revision_required|client_revision →
// pending_sr_review. Requires at least one item (an empty BOQ can't be reviewed).
// The version snapshot is written by the DB trigger on this transition.
// ---------------------------------------------------------------------------
export async function submitBoqForReviewAction(input: unknown): Promise<ActionResult> {
  const { userId, profile } = await requireRole([...CAN_SUBMIT]);

  const parsed = submitBoqSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const { boq_id } = parsed.data;

  const supabase = createClient();
  const loaded = await loadBoq(supabase, boq_id);
  if (!loaded.ok) return loaded;
  const boq = loaded.boq;

  if (!RESUBMITTABLE.includes(boq.status)) {
    return {
      ok: false,
      error: "This BOQ can't be submitted for review from its current state.",
    };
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
    .update({ status: "pending_sr_review" })
    .eq("id", boq_id)
    .in("status", RESUBMITTABLE) // guard against a concurrent transition
    .select("id");

  if (error) return { ok: false, error: friendly(error.message) };
  if (!data || data.length === 0) {
    return { ok: false, error: "You don't have permission to submit this BOQ." };
  }

  // Timeline entry — a first submit vs a resubmit after a revision request.
  await recordApproval(supabase, {
    boqId: boq_id,
    action: boq.status === "draft" ? "submitted" : "resubmitted",
    performedBy: userId,
    performedByName: profile.full_name,
    fromStatus: boq.status,
    toStatus: "pending_sr_review",
  });

  // A resubmit after a client revision closes out any open client request.
  if (boq.status === "client_revision") {
    await supabase
      .from("client_revision_requests")
      .update({ status: "resolved" })
      .eq("boq_id", boq_id)
      .eq("status", "pending");
  }

  // In-app heads-up to the project's Sr Architect (no email — not in §10).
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
      message: `${(project as { name: string }).name}: a BOQ has been submitted for review.`,
      referenceId: boq_id,
      referenceType: "boq",
    });
  }

  revalidatePath(`/boqs/${boq_id}`);
  revalidatePath("/boqs");
  return { ok: true, status: "pending_sr_review" };
}

// ---------------------------------------------------------------------------
// APPROVE (internal) — pending_sr_review → sr_approved. Sr/Admin only. This is
// the explicit intermediate state: the Sr approves internally, then dispatches
// to the client as a separate action (CLAUDE.md §9).
// ---------------------------------------------------------------------------
export async function srApproveBoqAction(input: unknown): Promise<ActionResult> {
  const { userId, profile } = await requireRole([...CAN_REVIEW]);

  const parsed = srApproveBoqSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const { boq_id } = parsed.data;

  const supabase = createClient();
  const loaded = await loadBoq(supabase, boq_id);
  if (!loaded.ok) return loaded;
  const boq = loaded.boq;

  if (boq.status !== "pending_sr_review") {
    return { ok: false, error: "Only a BOQ awaiting review can be approved." };
  }

  const { data, error } = await supabase
    .from("boqs")
    .update({ status: "sr_approved", reviewed_by: userId })
    .eq("id", boq_id)
    .eq("status", "pending_sr_review")
    .select("id");

  if (error) return { ok: false, error: friendly(error.message) };
  if (!data || data.length === 0) {
    return { ok: false, error: "You don't have permission to approve this BOQ." };
  }

  await recordApproval(supabase, {
    boqId: boq_id,
    action: "sr_approved",
    performedBy: userId,
    performedByName: profile.full_name,
    fromStatus: "pending_sr_review",
    toStatus: "sr_approved",
  });

  // Let the author know it cleared review and is ready to dispatch.
  if (boq.created_by && boq.created_by !== userId) {
    await createNotification({
      userId: boq.created_by,
      type: "boq_sr_approved",
      title: `Approved — ${boq.boq_number ?? boq.title}`,
      message: "A Senior Architect approved this BOQ. It's ready to send to the client.",
      referenceId: boq_id,
      referenceType: "boq",
    });
  }

  revalidatePath(`/boqs/${boq_id}`);
  revalidatePath("/boqs");
  return { ok: true, status: "sr_approved" };
}

// ---------------------------------------------------------------------------
// REQUEST REVISION (Sr) — pending_sr_review → revision_required. Sr/Admin only.
// A note is always recorded and sent to the author, who edits and resubmits.
// revision_count tracks these Sr-reject cycles.
// ---------------------------------------------------------------------------
export async function requestBoqRevisionAction(input: unknown): Promise<ActionResult> {
  const { userId, profile } = await requireRole([...CAN_REVIEW]);

  const parsed = requestBoqRevisionSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { boq_id, note } = parsed.data;

  const supabase = createClient();
  const loaded = await loadBoq(supabase, boq_id);
  if (!loaded.ok) return loaded;
  const boq = loaded.boq;

  if (boq.status !== "pending_sr_review") {
    return {
      ok: false,
      error: "You can only request a revision on a BOQ that's awaiting review.",
    };
  }

  const { data, error } = await supabase
    .from("boqs")
    .update({ status: "revision_required", revision_count: boq.revision_count + 1 })
    .eq("id", boq_id)
    .eq("status", "pending_sr_review")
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

  const versionNumber =
    (latest as { version_number: number } | null)?.version_number ?? null;

  await supabase.from("boq_revision_notes").insert({
    boq_id,
    version_number: versionNumber,
    note_text: note,
    created_by: userId,
  });

  await recordApproval(supabase, {
    boqId: boq_id,
    action: "sr_rejected",
    performedBy: userId,
    performedByName: profile.full_name,
    fromStatus: "pending_sr_review",
    toStatus: "revision_required",
    notes: note,
    versionNumber,
  });

  // Notify the BOQ's author (the Jr who drafted it) — in-app, no email (§10).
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
  return { ok: true, status: "revision_required" };
}

// ---------------------------------------------------------------------------
// SEND TO CLIENT — sr_approved → client_review. Sr/Admin only. Stamps the
// client identity + dispatch date, then emails the client (trigger #1). This is
// now a separate step from the internal approval (CLAUDE.md §9).
// ---------------------------------------------------------------------------
export async function dispatchBoqAction(input: unknown): Promise<ActionResult> {
  const { userId, profile } = await requireRole([...CAN_REVIEW]);

  const parsed = dispatchBoqSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { boq_id, client_name, client_email, validity_days, message } = parsed.data;

  const supabase = createClient();
  const loaded = await loadBoq(supabase, boq_id);
  if (!loaded.ok) return loaded;
  const boq = loaded.boq;

  if (boq.status !== "sr_approved") {
    return {
      ok: false,
      error: "This BOQ isn't ready to send. It must be internally approved first.",
    };
  }

  const { data, error } = await supabase
    .from("boqs")
    .update({
      status: "client_review",
      reviewed_by: userId,
      dispatch_date: new Date().toISOString(),
      client_name,
      client_email,
      validity_days: validity_days ?? boq.validity_days,
    })
    .eq("id", boq_id)
    .eq("status", "sr_approved")
    .select("id");

  if (error) return { ok: false, error: friendly(error.message) };
  if (!data || data.length === 0) {
    return { ok: false, error: "You don't have permission to dispatch this BOQ." };
  }

  await recordApproval(supabase, {
    boqId: boq_id,
    action: "dispatched",
    performedBy: userId,
    performedByName: profile.full_name,
    fromStatus: "sr_approved",
    toStatus: "client_review",
    notes: client_email ? `Sent to ${client_name ?? client_email}` : null,
  });

  await notifyBoqDispatched({
    boqId: boq_id,
    boqNumber: boq.boq_number,
    title: boq.title,
    projectName: await projectName(supabase, boq.project_id),
    clientEmail: client_email,
    clientName: client_name,
    validityDays: validity_days ?? boq.validity_days,
    message,
  });

  revalidatePath(`/boqs/${boq_id}`);
  revalidatePath("/boqs");
  return { ok: true, status: "client_review" };
}
