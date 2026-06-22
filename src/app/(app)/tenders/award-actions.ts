"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  notifyTenderAwarded,
  notifyTenderClosed,
} from "@/lib/notifications";
import {
  awardTenderSchema,
  type TenderStatus,
} from "@/lib/validations/tender";
import { rankBidsForAward } from "@/lib/award";
import { loadFinalizedNegotiations } from "./[id]/matrix/load";

// =============================================================================
// Award L1 (Step 14, CLAUDE.md §11 + §8). A Senior Architect / Admin closes a
// tender by awarding it to the lowest (L1) submitted bid. The transition is the
// single source-of-truth write: tenders.status -> 'awarded' AND
// tenders.awarded_bid_id = <bid> in one UPDATE (atomic). Everything after the
// commit — the LOI download link, award/closed emails + in-app notifications —
// is best-effort and must never roll back the award.
//
// Guards:
//   • role admin/sr (jr excluded from awarding, like negotiation §3)
//   • source status published | under_evaluation (not already awarded/cancelled)
//   • the submission deadline has passed (all bids are in before we pick L1)
//   • the chosen bid is SUBMITTED, belongs to this tender, and is the lowest
//     EFFECTIVE total (L1) — negotiated total where a finalized negotiation
//     exists, else the submitted amount — or one of the tied-lowest, which the
//     Sr selects manually (§12)
// RLS (manages_tender) is the real boundary on the tenders UPDATE; we re-check
// here for friendly errors + the L1 constraint the DB doesn't know about.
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

type AwardedTender = {
  id: string;
  status: TenderStatus;
  project_id: string;
  tender_number: string | null;
  title: string;
  submission_deadline: string | null;
  awarded_bid_id: string | null;
};

// Notify the winner (LOI) and every other invited contractor (tender closed).
// Loaded with the acting Sr/Admin's RLS session — internal staff can read the
// project's profiles + invitations. Entirely best-effort.
async function sendAwardNotices(
  supabase: DbClient,
  tender: AwardedTender,
  winnerContractorId: string,
): Promise<void> {
  try {
    const { data: project } = await supabase
      .from("projects")
      .select("name")
      .eq("id", tender.project_id)
      .maybeSingle();
    const projectName = (project as { name: string } | null)?.name ?? "Project";

    // Everyone invited to this tender.
    const { data: invRows } = await supabase
      .from("tender_invitations")
      .select("contractor_id")
      .eq("tender_id", tender.id);
    const invitedIds = [
      ...new Set(
        ((invRows as { contractor_id: string }[] | null) ?? []).map(
          (r) => r.contractor_id,
        ),
      ),
    ];
    // Make sure the winner is always notified even if (defensively) not invited.
    const allIds = [...new Set([winnerContractorId, ...invitedIds])];
    if (allIds.length === 0) return;

    const { data: profRows } = await supabase
      .from("profiles")
      .select("id, email, full_name")
      .in("id", allIds);
    const byId = new Map(
      ((profRows as { id: string; email: string; full_name: string }[] | null) ?? []).map(
        (p) => [p.id, p],
      ),
    );

    const winner = byId.get(winnerContractorId);
    if (winner) {
      await notifyTenderAwarded({
        tenderId: tender.id,
        tenderNumber: tender.tender_number,
        title: tender.title,
        projectName,
        contractor: winner,
      });
    }

    for (const id of invitedIds) {
      if (id === winnerContractorId) continue;
      const c = byId.get(id);
      if (!c) continue;
      await notifyTenderClosed({
        tenderId: tender.id,
        tenderNumber: tender.tender_number,
        title: tender.title,
        projectName,
        contractor: c,
      });
    }
  } catch (err) {
    console.error("sendAwardNotices failed", err);
  }
}

export async function awardTenderAction(input: unknown): Promise<ActionResult> {
  await requireRole(["admin", "sr_architect"]);

  const parsed = awardTenderSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { id, bid_id } = parsed.data;

  const supabase = createClient();

  // Load the tender (RLS: manages_tender for internal staff).
  const { data: tenderRow } = await supabase
    .from("tenders")
    .select(
      "id, status, project_id, tender_number, title, submission_deadline, awarded_bid_id",
    )
    .eq("id", id)
    .maybeSingle();
  if (!tenderRow) {
    return { ok: false, error: "You don't have access to this tender." };
  }
  const tender = tenderRow as AwardedTender;

  if (tender.status === "awarded") {
    return { ok: false, error: "This tender has already been awarded." };
  }
  if (tender.status !== "published" && tender.status !== "under_evaluation") {
    return {
      ok: false,
      error: "Only a published tender can be awarded.",
    };
  }

  // All bids must be in: the submission deadline has to have passed.
  const deadlinePassed =
    !!tender.submission_deadline &&
    new Date(tender.submission_deadline).getTime() <= Date.now();
  if (!deadlinePassed) {
    return {
      ok: false,
      error: "You can award the tender only after the submission deadline has passed.",
    };
  }

  // Submitted bids for this tender (RLS: admin/sr see all on a tender they manage).
  const { data: bidRows } = await supabase
    .from("vendor_bids")
    .select("id, contractor_id, total_quoted_amount")
    .eq("tender_id", id)
    .eq("status", "submitted");
  const bids =
    (bidRows as
      | { id: string; contractor_id: string; total_quoted_amount: number }[]
      | null) ?? [];
  if (bids.length === 0) {
    return { ok: false, error: "There are no submitted bids to award." };
  }

  // Rank by EFFECTIVE total: a bid with a finalized negotiation is ranked on its
  // negotiated total, otherwise on the submitted amount (CLAUDE.md §11). L1 is the
  // lowest effective total. Award stays a manual choice — this only constrains it
  // to the lowest qualifying bid (or one of the tied-lowest).
  const finalized = await loadFinalizedNegotiations(supabase, id);
  const ranked = rankBidsForAward(
    bids.map((b) => ({ id: b.id, total: b.total_quoted_amount, contractor_id: b.contractor_id })),
    finalized,
  );

  const chosen = ranked.bids.find((b) => b.id === bid_id);
  if (!chosen) {
    return { ok: false, error: "That bid is not a submitted bid on this tender." };
  }

  // L1 constraint: the chosen bid must be the lowest effective total (within a paise).
  if (!chosen.isL1) {
    return {
      ok: false,
      error: "You can only award the lowest bid (L1) by negotiated total.",
    };
  }

  // Atomic award: status + awarded_bid_id in one UPDATE, claiming the transition
  // from a still-open status (0-row guard wins a concurrent award/cancel race).
  const { data: updated, error } = await supabase
    .from("tenders")
    .update({ status: "awarded", awarded_bid_id: bid_id })
    .eq("id", id)
    .in("status", ["published", "under_evaluation"])
    .select("id");

  if (error) return { ok: false, error: friendly(error.message) };
  if (!updated || updated.length === 0) {
    return {
      ok: false,
      error: "This tender could not be awarded — it may have just changed status.",
    };
  }

  // Post-commit, best-effort: LOI to L1, "closed" to the rest.
  await sendAwardNotices(supabase, tender, chosen.contractor_id);

  revalidatePath(`/tenders/${id}/matrix`);
  revalidatePath(`/tenders/${id}`);
  revalidatePath("/tenders");
  return { ok: true };
}
