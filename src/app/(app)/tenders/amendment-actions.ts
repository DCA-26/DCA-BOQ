"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  notifyAmendmentRequested,
  notifyAmendmentResolved,
} from "@/lib/notifications";
import {
  requestAmendmentSchema,
  resolveAmendmentSchema,
} from "@/lib/validations/amendment";

// =============================================================================
// Negotiation loop (Step 12, CLAUDE.md §7 amendment rule). Surgical, single-item
// rate negotiation during the bid window — NOT a BOQ version.
//
//   CONTRACTOR  → requestAmendmentAction: proposes a rate on one BOQ item they
//                 can see. RLS (boq_amendments_insert) is the hard gate: must be
//                 a contractor, invited to the tender, and the tender published &
//                 before its deadline. We snapshot the (blind) architect_rate into
//                 original_rate server-side and NEVER return it to the contractor.
//   SR / ADMIN  → resolveAmendmentAction: accept (apply proposed_rate to
//                 boq_items.architect_rate — recalc triggers fire, NO new version
//                 snapshot per §7) or decline, with an optional note.
//
// quoted_amount stays put: it's quoted_rate × boq_item.quantity, and an amendment
// changes architect_rate (the architect's reference), not quantity — so existing
// bid totals don't move. The amendment only repositions the architect's rate.
// =============================================================================

export type ActionResult = { ok: true } | { ok: false; error: string };
type DbClient = ReturnType<typeof createClient>;

function friendly(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("row-level") || m.includes("policy") || m.includes("permission")) {
    return "You don't have permission to do that.";
  }
  return "Something went wrong. Please try again.";
}

type OpenTender = {
  id: string;
  status: string;
  boq_id: string;
  project_id: string;
  tender_number: string | null;
  title: string;
  submission_deadline: string | null;
};

// Load the tender via RLS (a contractor reads it only if invited and it's
// published+) and assert the negotiation window is open: published AND before the
// submission deadline. Mirrors the bid-flow write window — the DB RLS on
// boq_amendments_insert re-checks the same conditions as the authoritative gate.
async function loadOpenTender(
  supabase: DbClient,
  tenderId: string,
): Promise<{ ok: true; tender: OpenTender } | { ok: false; error: string }> {
  const { data } = await supabase
    .from("tenders")
    .select(
      "id, status, boq_id, project_id, tender_number, title, submission_deadline",
    )
    .eq("id", tenderId)
    .maybeSingle();
  if (!data) return { ok: false, error: "You don't have access to this tender." };

  const tender = data as OpenTender;
  if (tender.status !== "published") {
    return { ok: false, error: "This tender isn't open for negotiation." };
  }
  if (
    !tender.submission_deadline ||
    new Date(tender.submission_deadline).getTime() <= Date.now()
  ) {
    return {
      ok: false,
      error: "The submission deadline has passed. Negotiation is closed.",
    };
  }
  return { ok: true, tender };
}

// ---------------------------------------------------------------------------
// REQUEST — a contractor proposes a new rate on a single BOQ item.
// ---------------------------------------------------------------------------
export async function requestAmendmentAction(
  input: unknown,
): Promise<ActionResult> {
  const { userId, profile } = await requireRole(["contractor"]);

  const parsed = requestAmendmentSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { tender_id, boq_item_id, proposed_rate, justification } = parsed.data;

  const supabase = createClient();

  const open = await loadOpenTender(supabase, tender_id);
  if (!open.ok) return open;
  const tender = open.tender;

  // The item must belong to THIS tender's BOQ and be visible to the contractor
  // (masking view returns item_name; never the architect_rate).
  const { data: itemVisible } = await supabase
    .from("boq_items_visible")
    .select("id, item_name")
    .eq("boq_id", tender.boq_id)
    .eq("id", boq_item_id)
    .maybeSingle();
  const item = itemVisible as { id: string; item_name: string } | null;
  if (!item) return { ok: false, error: "That item isn't part of this tender." };

  // One open request per item per contractor — don't let the loop be spammed.
  const { data: pending } = await supabase
    .from("boq_amendments")
    .select("id")
    .eq("tender_id", tender_id)
    .eq("boq_item_id", boq_item_id)
    .eq("requested_by", userId)
    .eq("status", "pending")
    .maybeSingle();
  if (pending) {
    return {
      ok: false,
      error: "You already have a pending request for this item.",
    };
  }

  // Snapshot the architect's current rate as original_rate. The contractor is
  // BLIND to architect_rate, so this trusted read uses the admin client. The value
  // is stored for the Sr's reference and is NEVER returned to the contractor (the
  // contractor-facing page query omits original_rate — see [id]/page.tsx).
  let originalRate = 0;
  try {
    const admin = createAdminClient();
    const { data: itemRow } = await admin
      .from("boq_items")
      .select("architect_rate")
      .eq("id", boq_item_id)
      .eq("boq_id", tender.boq_id)
      .maybeSingle();
    originalRate = (itemRow as { architect_rate: number } | null)?.architect_rate ?? 0;
  } catch (err) {
    console.error("requestAmendmentAction: rate snapshot failed", err);
    originalRate = 0;
  }

  // Insert via the contractor's RLS client so boq_amendments_insert (role +
  // invitation + published-before-deadline) is the authoritative boundary.
  const { error } = await supabase.from("boq_amendments").insert({
    boq_id: tender.boq_id,
    tender_id,
    requested_by: userId,
    boq_item_id,
    original_rate: originalRate,
    proposed_rate,
    justification,
    status: "pending",
  });
  if (error) return { ok: false, error: friendly(error.message) };

  await notifyAmendmentRequested({
    tenderId: tender.id,
    tenderNumber: tender.tender_number,
    title: tender.title,
    projectId: tender.project_id,
    itemName: item.item_name,
    contractorName: profile.full_name,
  });

  revalidatePath(`/tenders/${tender_id}`);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// RESOLVE — an Sr/Admin accepts (applies the rate) or declines a proposal.
// Jr architects can read the negotiation but never resolve it (§3: Sr handles
// negotiation) — enforced here beyond RLS (manages_tender would also admit jr).
// ---------------------------------------------------------------------------
export async function resolveAmendmentAction(
  input: unknown,
): Promise<ActionResult> {
  await requireRole(["admin", "sr_architect"]);

  const parsed = resolveAmendmentSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { amendment_id, decision, sr_response_note } = parsed.data;

  const supabase = createClient();

  // Load via RLS (boq_amendments_update uses manages_tender — same predicate).
  const { data: amRow } = await supabase
    .from("boq_amendments")
    .select(
      "id, boq_id, tender_id, boq_item_id, requested_by, proposed_rate, status",
    )
    .eq("id", amendment_id)
    .maybeSingle();
  const am = amRow as
    | {
        id: string;
        boq_id: string;
        tender_id: string;
        boq_item_id: string;
        requested_by: string;
        proposed_rate: number;
        status: string;
      }
    | null;
  if (!am) return { ok: false, error: "You don't have access to this request." };
  if (am.status !== "pending") {
    return { ok: false, error: "This request has already been resolved." };
  }

  // Claim the decision first (0-row guard = a concurrent resolve won the race).
  // The status transition is the authoritative record of the outcome.
  const { data: claimed, error: claimError } = await supabase
    .from("boq_amendments")
    .update({
      status: decision,
      sr_response_note,
      resolved_at: new Date().toISOString(),
    })
    .eq("id", amendment_id)
    .eq("status", "pending")
    .select("id");
  if (claimError) return { ok: false, error: friendly(claimError.message) };
  if (!claimed || claimed.length === 0) {
    return { ok: false, error: "This request has already been resolved." };
  }

  // Accept → surgically apply the proposed rate to the BOQ item. This is allowed
  // even on a FINALIZED BOQ (boq_items_write = can_edit_boq, which is
  // status-agnostic) and updating architect_rate does NOT fire a version snapshot
  // (those fire only on a boqs status transition, §7). The recalc trigger updates
  // section_total / grand_total. Setting architect_rate = proposed_rate is
  // deterministic, so even a concurrent double-accept is harmless.
  if (decision === "accepted") {
    const { data: upd, error: updError } = await supabase
      .from("boq_items")
      .update({ architect_rate: am.proposed_rate })
      .eq("id", am.boq_item_id)
      .eq("boq_id", am.boq_id)
      .select("id");
    if (updError) return { ok: false, error: friendly(updError.message) };
    if (!upd || upd.length === 0) {
      return { ok: false, error: "Couldn't update the item rate. Please try again." };
    }
  }

  // Notify the contractor (in-app). Read tender + item name via RLS (internal
  // staff can read both).
  const [{ data: tenderRow }, { data: itemRow }] = await Promise.all([
    supabase
      .from("tenders")
      .select("tender_number, title")
      .eq("id", am.tender_id)
      .maybeSingle(),
    supabase
      .from("boq_items")
      .select("item_name")
      .eq("id", am.boq_item_id)
      .maybeSingle(),
  ]);
  const t = tenderRow as { tender_number: string | null; title: string } | null;

  await notifyAmendmentResolved({
    tenderId: am.tender_id,
    tenderNumber: t?.tender_number ?? null,
    title: t?.title ?? "the tender",
    contractorId: am.requested_by,
    itemName: (itemRow as { item_name: string } | null)?.item_name ?? "an item",
    decision,
    srNote: sr_response_note,
  });

  revalidatePath(`/tenders/${am.tender_id}`);
  return { ok: true };
}
