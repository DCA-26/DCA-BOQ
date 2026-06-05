"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { notifyBidSubmitted } from "@/lib/notifications";
import {
  saveBidSchema,
  submitBidSchema,
} from "@/lib/validations/bid";

// =============================================================================
// Contractor bid actions (Step 11). A contractor bids BLIND on a tender they
// were invited to: a quoted_rate per BOQ line item. quoted_amount and bid totals
// are computed in the DB (triggers calc_quoted_amount / recalc_bid_total) and are
// NEVER accepted from the client. RLS (migration 7) is the real boundary:
//   - vendor_bids_insert requires my_role()='contractor' + an invitation exists.
//   - vendor_bids/vendor_bid_items writes are scoped to the contractor's own bid.
// These actions additionally enforce the WRITE WINDOW (tender published AND
// before the submission deadline) and the draft → submitted LOCK.
// =============================================================================

export type ActionResult = { ok: true } | { ok: false; error: string };
type DbClient = ReturnType<typeof createClient>;

function friendly(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("row-level") || m.includes("policy") || m.includes("permission")) {
    return "You don't have permission to do that.";
  }
  if (m.includes("duplicate") || m.includes("unique")) {
    return "You already have a bid for this tender.";
  }
  return "Something went wrong. Please try again.";
}

type LoadedTender = {
  id: string;
  status: string;
  boq_id: string;
  project_id: string;
  tender_number: string | null;
  title: string;
  submission_deadline: string | null;
};

// Load the tender via RLS (a contractor can read it only if invited and it's
// published+). Returns a clear error if it isn't open for bidding right now.
async function loadOpenTender(
  supabase: DbClient,
  tenderId: string,
): Promise<{ ok: true; tender: LoadedTender } | { ok: false; error: string }> {
  const { data } = await supabase
    .from("tenders")
    .select(
      "id, status, boq_id, project_id, tender_number, title, submission_deadline",
    )
    .eq("id", tenderId)
    .maybeSingle();
  if (!data) return { ok: false, error: "You don't have access to this tender." };

  const tender = data as LoadedTender;
  if (tender.status !== "published") {
    return { ok: false, error: "This tender isn't open for bidding." };
  }
  if (
    !tender.submission_deadline ||
    new Date(tender.submission_deadline).getTime() <= Date.now()
  ) {
    return { ok: false, error: "The submission deadline has passed. Bidding is closed." };
  }
  return { ok: true, tender };
}

// Get the contractor's own bid for this tender, creating a draft if none exists.
// Returns an error if the bid is already submitted/withdrawn (locked).
async function getOrCreateDraftBid(
  supabase: DbClient,
  tenderId: string,
  contractorId: string,
): Promise<{ ok: true; bidId: string } | { ok: false; error: string }> {
  const existing = await supabase
    .from("vendor_bids")
    .select("id, status")
    .eq("tender_id", tenderId)
    .eq("contractor_id", contractorId)
    .maybeSingle();

  const row = existing.data as { id: string; status: string } | null;
  if (row) {
    if (row.status !== "draft") {
      return { ok: false, error: "Your bid has already been submitted and is locked." };
    }
    return { ok: true, bidId: row.id };
  }

  const { data, error } = await supabase
    .from("vendor_bids")
    .insert({ tender_id: tenderId, contractor_id: contractorId, status: "draft" })
    .select("id")
    .maybeSingle();

  if (data) return { ok: true, bidId: (data as { id: string }).id };

  // A concurrent save may have created it first — re-read.
  if (error) {
    const retry = await supabase
      .from("vendor_bids")
      .select("id, status")
      .eq("tender_id", tenderId)
      .eq("contractor_id", contractorId)
      .maybeSingle();
    const r = retry.data as { id: string; status: string } | null;
    if (r) {
      if (r.status !== "draft") {
        return { ok: false, error: "Your bid has already been submitted and is locked." };
      }
      return { ok: true, bidId: r.id };
    }
    return { ok: false, error: friendly(error.message) };
  }
  return { ok: false, error: "You don't have permission to bid on this tender." };
}

// Persist quoted rates. Incoming items are filtered to the tender's actual BOQ
// items (read via the masking view) so a contractor can't post rates against
// items outside this tender. quoted_amount is omitted — the DB computes it.
async function writeBidItems(
  supabase: DbClient,
  bidId: string,
  boqId: string,
  items: { boq_item_id: string; quoted_rate: number; remarks: string | null }[],
): Promise<{ ok: true; validIds: Set<string> } | { ok: false; error: string }> {
  const { data: visible } = await supabase
    .from("boq_items_visible")
    .select("id")
    .eq("boq_id", boqId);
  const validIds = new Set(
    ((visible as { id: string }[] | null) ?? []).map((r) => r.id),
  );

  const rows = items
    .filter((it) => validIds.has(it.boq_item_id))
    .map((it) => ({
      bid_id: bidId,
      boq_item_id: it.boq_item_id,
      quoted_rate: it.quoted_rate,
      remarks: it.remarks,
    }));

  if (rows.length === 0) {
    return { ok: false, error: "None of those items belong to this tender." };
  }

  const { error } = await supabase
    .from("vendor_bid_items")
    .upsert(rows, { onConflict: "bid_id,boq_item_id" });
  if (error) return { ok: false, error: friendly(error.message) };

  return { ok: true, validIds };
}

// ---------------------------------------------------------------------------
// SAVE DRAFT — upsert quoted rates without locking the bid.
// ---------------------------------------------------------------------------
export async function saveBidDraftAction(input: unknown): Promise<ActionResult> {
  const { userId } = await requireRole(["contractor"]);

  const parsed = saveBidSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { tender_id, remarks, items } = parsed.data;

  const supabase = createClient();
  const open = await loadOpenTender(supabase, tender_id);
  if (!open.ok) return open;

  const bid = await getOrCreateDraftBid(supabase, tender_id, userId);
  if (!bid.ok) return bid;

  const written = await writeBidItems(supabase, bid.bidId, open.tender.boq_id, items);
  if (!written.ok) return written;

  const { error } = await supabase
    .from("vendor_bids")
    .update({ remarks })
    .eq("id", bid.bidId)
    .eq("status", "draft");
  if (error) return { ok: false, error: friendly(error.message) };

  revalidatePath(`/tenders/${tender_id}`);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// SUBMIT — save rates, then lock draft → submitted. Every BOQ line item must be
// quoted with a positive rate. Also advances the invitation to 'bid_submitted'
// and sends the confirmation email (#5). Once submitted the bid is immutable.
// ---------------------------------------------------------------------------
export async function submitBidAction(input: unknown): Promise<ActionResult> {
  const { userId, profile } = await requireRole(["contractor"]);

  const parsed = submitBidSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { tender_id, remarks, items } = parsed.data;

  const supabase = createClient();
  const open = await loadOpenTender(supabase, tender_id);
  if (!open.ok) return open;
  const tender = open.tender;

  const bid = await getOrCreateDraftBid(supabase, tender_id, userId);
  if (!bid.ok) return bid;

  const written = await writeBidItems(supabase, bid.bidId, tender.boq_id, items);
  if (!written.ok) return written;

  // Completeness: every BOQ item must be quoted with a positive rate.
  const rateByItem = new Map(items.map((it) => [it.boq_item_id, it.quoted_rate]));
  const missing = [...written.validIds].some(
    (id) => !rateByItem.has(id) || (rateByItem.get(id) ?? 0) <= 0,
  );
  if (missing) {
    return {
      ok: false,
      error: "Enter a rate greater than zero for every item before submitting.",
    };
  }

  // Lock: draft → submitted (0 rows = already submitted or a concurrent change).
  const { data, error } = await supabase
    .from("vendor_bids")
    .update({ remarks, status: "submitted", submitted_at: new Date().toISOString() })
    .eq("id", bid.bidId)
    .eq("status", "draft")
    .select("id");
  if (error) return { ok: false, error: friendly(error.message) };
  if (!data || data.length === 0) {
    return { ok: false, error: "Your bid has already been submitted." };
  }

  // Advance the invitation (best-effort) — don't fail the submission on this.
  await supabase
    .from("tender_invitations")
    .update({ status: "bid_submitted" })
    .eq("tender_id", tender_id)
    .eq("contractor_id", userId);

  // Confirmation email + in-app notification (#5), best-effort.
  const { data: proj } = await supabase
    .from("projects")
    .select("name")
    .eq("id", tender.project_id)
    .maybeSingle();
  await notifyBidSubmitted({
    tenderId: tender.id,
    tenderNumber: tender.tender_number,
    title: tender.title,
    projectName: (proj as { name: string } | null)?.name ?? "the project",
    contractor: { id: userId, email: profile.email, full_name: profile.full_name },
  });

  revalidatePath(`/tenders/${tender_id}`);
  revalidatePath("/tenders");
  return { ok: true };
}
