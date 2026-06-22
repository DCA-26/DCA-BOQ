// =============================================================================
// Award L1 model (CLAUDE.md §11, §12). Pure data → model — NO server imports, so
// the same logic backs the award server action (the constraint) and the Award
// panel / matrix page (what's shown). That guarantees the bid the UI marks "L1"
// is exactly the one the action will let you award.
//
// "L1" here is the lowest EFFECTIVE total, not the lowest raw bid: where a bid
// has a FINALIZED internal negotiation, its negotiated total is used instead of
// the submitted amount. A draft (un-finalized) negotiation never counts — only a
// finalized one moves the bid's effective total. Award stays a manual click; this
// only decides which bid(s) qualify as the lowest.
//
//   effective total = finalized ? max(0, Σ negotiated_amount − lump) : submitted
// =============================================================================

// Totals are numeric(14,2); compare on whole paise to avoid float wobble.
const TIE_EPSILON = 0.005;

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

// A finalized negotiation reduced to the two numbers that move a bid's total:
// the sum of its per-line negotiated amounts and the lump-sum taken off the total.
export type FinalizedNegotiation = {
  bidId: string;
  negotiatedSubtotal: number; // Σ tender_negotiation_items.negotiated_amount
  overallDiscountAmount: number; // tender_negotiations.overall_discount_amount
};

// The effective total used to rank a bid for award. Falls back to the submitted
// amount when there's no finalized negotiation for it.
export function effectiveBidTotal(
  submittedTotal: number,
  neg: FinalizedNegotiation | undefined,
): number {
  if (!neg) return submittedTotal;
  return Math.max(0, round2(neg.negotiatedSubtotal - neg.overallDiscountAmount));
}

export type AwardBidInput = {
  id: string;
  total: number; // vendor_bids.total_quoted_amount (submitted)
};

export type RankedBid<T> = T & {
  effectiveTotal: number;
  negotiated: boolean; // a finalized negotiation set this bid's effective total
  isL1: boolean;
  isTie: boolean;
};

export type AwardRanking<T> = {
  bids: RankedBid<T>[];
  l1Total: number | null;
  hasTie: boolean;
};

// Rank submitted bids by effective total and flag the L1 (lowest) — and any tie
// for lowest, which the Sr. resolves by hand (§12). `finalizedByBid` carries only
// finalized negotiations; anything else is ignored.
export function rankBidsForAward<T extends AwardBidInput>(
  bids: T[],
  finalizedByBid: Map<string, FinalizedNegotiation>,
): AwardRanking<T> {
  const enriched = bids.map((b) => {
    const neg = finalizedByBid.get(b.id);
    return { bid: b, effectiveTotal: effectiveBidTotal(b.total, neg), negotiated: !!neg };
  });

  const l1Total =
    enriched.length > 0 ? Math.min(...enriched.map((e) => e.effectiveTotal)) : null;
  const isMin = (t: number) => l1Total != null && Math.abs(t - l1Total) < TIE_EPSILON;
  const minHolders = enriched.filter((e) => isMin(e.effectiveTotal));
  const hasTie = minHolders.length > 1;

  return {
    bids: enriched.map((e) => ({
      ...e.bid,
      effectiveTotal: e.effectiveTotal,
      negotiated: e.negotiated,
      isL1: isMin(e.effectiveTotal),
      isTie: hasTie && isMin(e.effectiveTotal),
    })),
    l1Total,
    hasTie,
  };
}

// Fold raw tender_negotiation_items rows (for finalized negotiations) into the
// per-bid FinalizedNegotiation map rankBidsForAward expects.
export function buildFinalizedNegotiations(
  negotiations: { id: string; bid_id: string; overall_discount_amount: number }[],
  items: { negotiation_id: string; negotiated_amount: number }[],
): Map<string, FinalizedNegotiation> {
  const subtotalByNeg = new Map<string, number>();
  for (const it of items) {
    subtotalByNeg.set(
      it.negotiation_id,
      (subtotalByNeg.get(it.negotiation_id) ?? 0) + it.negotiated_amount,
    );
  }
  const byBid = new Map<string, FinalizedNegotiation>();
  for (const n of negotiations) {
    byBid.set(n.bid_id, {
      bidId: n.bid_id,
      negotiatedSubtotal: round2(subtotalByNeg.get(n.id) ?? 0),
      overallDiscountAmount: n.overall_discount_amount,
    });
  }
  return byBid;
}
