import { describe, it, expect } from "vitest";
import {
  rankBidsForAward,
  buildFinalizedNegotiations,
  effectiveBidTotal,
  type FinalizedNegotiation,
} from "@/lib/award";

// =============================================================================
// Award L1 ranking (CLAUDE.md §11, §12). L1 is the lowest EFFECTIVE total: the
// negotiated total where a negotiation is finalized, otherwise the submitted bid.
// A wrong L1 here lets the wrong bid be awarded — a build-blocking bug.
// =============================================================================

function neg(bidId: string, subtotal: number, lump = 0): FinalizedNegotiation {
  return { bidId, negotiatedSubtotal: subtotal, overallDiscountAmount: lump };
}

describe("effectiveBidTotal", () => {
  it("falls back to the submitted total with no finalized negotiation", () => {
    expect(effectiveBidTotal(1000, undefined)).toBe(1000);
  });

  it("uses negotiated subtotal minus the lump-sum discount", () => {
    expect(effectiveBidTotal(1000, neg("b", 900, 50))).toBe(850);
  });

  it("never goes below zero", () => {
    expect(effectiveBidTotal(1000, neg("b", 100, 500))).toBe(0);
  });
});

describe("rankBidsForAward", () => {
  it("marks the lowest submitted bid L1 when nothing is negotiated", () => {
    const ranked = rankBidsForAward(
      [
        { id: "a", total: 1200 },
        { id: "b", total: 1000 },
        { id: "c", total: 1100 },
      ],
      new Map(),
    );
    expect(ranked.l1Total).toBe(1000);
    expect(ranked.hasTie).toBe(false);
    expect(ranked.bids.find((b) => b.id === "b")?.isL1).toBe(true);
    expect(ranked.bids.find((b) => b.id === "a")?.isL1).toBe(false);
  });

  it("re-ranks once a higher bid is negotiated below the others", () => {
    // 'a' submitted highest (1200) but negotiates down to 900 — now L1.
    const finalized = new Map([["a", neg("a", 900, 0)]]);
    const ranked = rankBidsForAward(
      [
        { id: "a", total: 1200 },
        { id: "b", total: 1000 },
      ],
      finalized,
    );
    expect(ranked.l1Total).toBe(900);
    const a = ranked.bids.find((b) => b.id === "a");
    expect(a?.isL1).toBe(true);
    expect(a?.negotiated).toBe(true);
    expect(ranked.bids.find((b) => b.id === "b")?.isL1).toBe(false);
  });

  it("only finalized negotiations count — drafts are not in the map", () => {
    // No finalized negotiation for 'a' → ranks on its submitted 1200.
    const ranked = rankBidsForAward(
      [
        { id: "a", total: 1200 },
        { id: "b", total: 1000 },
      ],
      new Map(),
    );
    expect(ranked.bids.find((b) => b.id === "a")?.negotiated).toBe(false);
    expect(ranked.l1Total).toBe(1000);
  });

  it("flags a tie on equal effective totals", () => {
    const finalized = new Map([["a", neg("a", 1000, 0)]]);
    const ranked = rankBidsForAward(
      [
        { id: "a", total: 1200 },
        { id: "b", total: 1000 },
      ],
      finalized,
    );
    expect(ranked.hasTie).toBe(true);
    expect(ranked.bids.filter((b) => b.isTie).map((b) => b.id).sort()).toEqual([
      "a",
      "b",
    ]);
  });
});

describe("buildFinalizedNegotiations", () => {
  it("sums per-line negotiated amounts per bid", () => {
    const map = buildFinalizedNegotiations(
      [
        { id: "neg-1", bid_id: "a", overall_discount_amount: 50 },
        { id: "neg-2", bid_id: "b", overall_discount_amount: 0 },
      ],
      [
        { negotiation_id: "neg-1", negotiated_amount: 600 },
        { negotiation_id: "neg-1", negotiated_amount: 300 },
        { negotiation_id: "neg-2", negotiated_amount: 1000 },
      ],
    );
    expect(map.get("a")).toEqual({
      bidId: "a",
      negotiatedSubtotal: 900,
      overallDiscountAmount: 50,
    });
    expect(effectiveBidTotal(9999, map.get("a"))).toBe(850);
    expect(effectiveBidTotal(9999, map.get("b"))).toBe(1000);
  });
});
