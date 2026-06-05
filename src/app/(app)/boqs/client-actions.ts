"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  notifyBoqApproved,
  notifyBoqRevisionRequested,
} from "@/lib/notifications";
import {
  approveBoqSchema,
  requestRevisionSchema,
  type BoqStatus,
} from "@/lib/validations/boq";

// =============================================================================
// Client portal transitions (CLAUDE.md §7), the client half of the BOQ state
// machine:
//   client: client_dispatched → finalized          (approve)
//   client: client_dispatched → revision_required   (request revision)
// Only the email-matched client may act. RLS `boqs_update_client` (migration 4)
// is the real boundary — it permits the matched client to update their own BOQ
// from client_dispatched|revision_required. These actions additionally enforce
// role === 'client' AND the exact source status (client_dispatched), so a client
// can act exactly once per dispatch. The finalized snapshot is written by the DB
// trigger (migration 5). Per-item remarks go to boq_item_remarks (RLS requires
// my_role()='client' AND client_email = my_email()).
// =============================================================================

export type ClientActionResult =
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
  boq_number: string | null;
  title: string;
  client_name: string | null;
};

// RLS-scoped fetch: a client sees only their own BOQ on dispatched/finalized/
// revision_required (has_boq_access). No row => no access.
async function loadBoq(
  supabase: DbClient,
  boqId: string,
): Promise<{ ok: true; boq: LoadedBoq } | { ok: false; error: string }> {
  const { data } = await supabase
    .from("boqs")
    .select("id, status, project_id, boq_number, title, client_name")
    .eq("id", boqId)
    .maybeSingle();
  if (!data) return { ok: false, error: "You don't have access to this BOQ." };
  return { ok: true, boq: data as LoadedBoq };
}

// ---------------------------------------------------------------------------
// APPROVE — client_dispatched → finalized. The BOQ becomes immutable; the
// finalized snapshot is written by the DB trigger. Notifies the Sr + team.
// ---------------------------------------------------------------------------
export async function approveBoqAction(input: unknown): Promise<ClientActionResult> {
  await requireRole(["client"]);

  const parsed = approveBoqSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const { boq_id } = parsed.data;

  const supabase = createClient();
  const loaded = await loadBoq(supabase, boq_id);
  if (!loaded.ok) return loaded;
  const boq = loaded.boq;

  if (boq.status !== "client_dispatched") {
    return {
      ok: false,
      error:
        boq.status === "finalized"
          ? "This BOQ has already been approved."
          : "This BOQ isn't awaiting your approval right now.",
    };
  }

  const { data, error } = await supabase
    .from("boqs")
    .update({ status: "finalized" })
    .eq("id", boq_id)
    .eq("status", "client_dispatched") // guard against concurrent change
    .select("id");

  if (error) return { ok: false, error: friendly(error.message) };
  if (!data || data.length === 0) {
    return { ok: false, error: "You don't have permission to approve this BOQ." };
  }

  const { data: project } = await supabase
    .from("projects")
    .select("name")
    .eq("id", boq.project_id)
    .maybeSingle();

  await notifyBoqApproved({
    boqId: boq_id,
    boqNumber: boq.boq_number,
    title: boq.title,
    projectId: boq.project_id,
    projectName: (project as { name: string } | null)?.name ?? "Project",
    clientName: boq.client_name,
  });

  revalidatePath(`/boqs/${boq_id}`);
  revalidatePath("/boqs");
  return { ok: true, status: "finalized" };
}

// ---------------------------------------------------------------------------
// REQUEST REVISION — client_dispatched → revision_required. Records the overall
// note on the BOQ and writes per-item remarks. Notifies the Sr Architect.
// revision_count is NOT incremented here (per CLAUDE.md §7 it tracks Sr-reject
// cycles only). The Sr re-dispatches or re-opens via the workflow actions.
// ---------------------------------------------------------------------------
export async function requestRevisionAction(input: unknown): Promise<ClientActionResult> {
  const { profile } = await requireRole(["client"]);

  const parsed = requestRevisionSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { boq_id, note, item_remarks } = parsed.data;

  const supabase = createClient();
  const loaded = await loadBoq(supabase, boq_id);
  if (!loaded.ok) return loaded;
  const boq = loaded.boq;

  if (boq.status !== "client_dispatched") {
    return {
      ok: false,
      error:
        boq.status === "revision_required"
          ? "You've already requested changes. The team is working on them."
          : "This BOQ isn't awaiting your review right now.",
    };
  }

  const { data, error } = await supabase
    .from("boqs")
    .update({ status: "revision_required", client_revision_note: note })
    .eq("id", boq_id)
    .eq("status", "client_dispatched")
    .select("id");

  if (error) return { ok: false, error: friendly(error.message) };
  if (!data || data.length === 0) {
    return { ok: false, error: "You don't have permission to do that." };
  }

  // Write per-item remarks. Keep only remarks whose item actually belongs to
  // this BOQ (defends against a tampered payload; RLS already gates the BOQ).
  let writtenRemarks = 0;
  if (item_remarks.length > 0) {
    const { data: itemRows } = await supabase
      .from("boq_items")
      .select("id")
      .eq("boq_id", boq_id);
    const validIds = new Set(
      ((itemRows as { id: string }[] | null) ?? []).map((r) => r.id),
    );
    const rows = item_remarks
      .filter((r) => validIds.has(r.boq_item_id))
      .map((r) => ({
        boq_id,
        boq_item_id: r.boq_item_id,
        client_email: profile.email,
        remark_text: r.remark,
      }));
    if (rows.length > 0) {
      // Best-effort: the status change already succeeded; a remark failure
      // shouldn't undo it. (RLS: my_role()='client' AND email match.)
      const { error: remarkError } = await supabase
        .from("boq_item_remarks")
        .insert(rows);
      if (!remarkError) writtenRemarks = rows.length;
      else console.error("requestRevisionAction: remark insert failed", remarkError);
    }
  }

  const { data: project } = await supabase
    .from("projects")
    .select("name")
    .eq("id", boq.project_id)
    .maybeSingle();

  await notifyBoqRevisionRequested({
    boqId: boq_id,
    boqNumber: boq.boq_number,
    title: boq.title,
    projectId: boq.project_id,
    projectName: (project as { name: string } | null)?.name ?? "Project",
    clientName: boq.client_name,
    note,
    itemRemarkCount: writtenRemarks,
  });

  revalidatePath(`/boqs/${boq_id}`);
  revalidatePath("/boqs");
  return { ok: true, status: "revision_required" };
}
