import { describe, it, expect } from "vitest";
import {
  buildComparisonMatrix,
  type MatrixItemInput,
  type MatrixBidInput,
  type MatrixRateInput,
} from "@/lib/comparison";

// =============================================================================
// Comparison Matrix model (CLAUDE.md §12). Deviation bands, L1 selection and tie
// handling. This is the logic the Sr/Admin matrix page and the export route
// share — a leak or a wrong L1 here is a build-blocking bug.
// =============================================================================

const items: MatrixItemInput[] = [
  {
    id: "item-1",
    section_name: "Civil",
    item_name: "RCC M25",
    unit: "Cum",
    quantity: 10,
    architect_rate: 100,
  },
];

function bid(
  id: string,
  total: number,
  contractor = id,
): MatrixBidInput {
  return {
    id,
    contractor_id: contractor,
    name: contractor,
    company: null,
    total,
    submitted_at: "2026-06-01T00:00:00Z",
  };
}

describe("deviation bands (±5% of architect_rate)", () => {
  function bandFor(quotedRate: number) {
    const rates: MatrixRateInput[] = [
      { bid_id: "b1", boq_item_id: "item-1", quoted_rate: quotedRate },
    ];
    const m = buildComparisonMatrix({
      items,
      bids: [bid("b1", 1000)],
      rates,
    });
    return m.rows[0].cells[0];
  }

  it("green within ±5%", () => {
    expect(bandFor(100).band).toBe("green"); // 0%
    expect(bandFor(105).band).toBe("green"); // +5% exactly
    expect(bandFor(95).band).toBe("green"); // -5% exactly
  });

  it("red when > +5% (over budget)", () => {
    const c = bandFor(106); // +6%
    expect(c.band).toBe("red");
    expect(c.deviation).toBeCloseTo(6);
  });

  it("orange when < -5% (suspiciously low)", () => {
    const c = bandFor(90); // -10%
    expect(c.band).toBe("orange");
    expect(c.deviation).toBeCloseTo(-10);
  });

  it("neutral when no rate quoted for the item", () => {
    const m = buildComparisonMatrix({
      items,
      bids: [bid("b1", 1000)],
      rates: [], // no quote for item-1
    });
    const cell = m.rows[0].cells[0];
    expect(cell.band).toBe("neutral");
    expect(cell.rate).toBeNull();
    expect(cell.deviation).toBeNull();
  });

  it("neutral when architect_rate is 0 (no reference, avoids div-by-zero)", () => {
    const m = buildComparisonMatrix({
      items: [{ ...items[0], architect_rate: 0 }],
      bids: [bid("b1", 1000)],
      rates: [{ bid_id: "b1", boq_item_id: "item-1", quoted_rate: 50 }],
    });
    expect(m.rows[0].cells[0].band).toBe("neutral");
  });
});

describe("L1 selection", () => {
  it("flags the single lowest grand total as L1", () => {
    const m = buildComparisonMatrix({
      items,
      bids: [bid("b1", 1200), bid("b2", 1000), bid("b3", 1100)],
      rates: [],
    });
    const byId = Object.fromEntries(m.contractors.map((c) => [c.bidId, c]));
    expect(byId.b2.isL1).toBe(true);
    expect(byId.b1.isL1).toBe(false);
    expect(byId.b3.isL1).toBe(false);
    expect(m.l1Total).toBe(1000);
    expect(m.hasTie).toBe(false);
    expect(byId.b2.isTie).toBe(false);
  });
});

describe("tie handling", () => {
  it("flags both lowest as L1 (Tie) within a paise", () => {
    const m = buildComparisonMatrix({
      items,
      bids: [bid("b1", 1000), bid("b2", 1000.004), bid("b3", 1500)],
      rates: [],
    });
    const byId = Object.fromEntries(m.contractors.map((c) => [c.bidId, c]));
    expect(m.hasTie).toBe(true);
    expect(byId.b1.isL1).toBe(true);
    expect(byId.b2.isL1).toBe(true); // within TIE_EPSILON of the min
    expect(byId.b1.isTie).toBe(true);
    expect(byId.b2.isTie).toBe(true);
    expect(byId.b3.isL1).toBe(false);
    expect(byId.b3.isTie).toBe(false);
  });

  it("a difference of more than a paise is NOT a tie", () => {
    const m = buildComparisonMatrix({
      items,
      bids: [bid("b1", 1000), bid("b2", 1000.5)],
      rates: [],
    });
    expect(m.hasTie).toBe(false);
    const byId = Object.fromEntries(m.contractors.map((c) => [c.bidId, c]));
    expect(byId.b1.isL1).toBe(true);
    expect(byId.b2.isL1).toBe(false);
  });
});

describe("architectRefTotal & empty bids", () => {
  it("architectRefTotal = Σ architect_rate × quantity", () => {
    const m = buildComparisonMatrix({ items, bids: [], rates: [] });
    expect(m.architectRefTotal).toBe(1000); // 100 × 10
    expect(m.l1Total).toBeNull();
    expect(m.contractors).toHaveLength(0);
    expect(m.hasTie).toBe(false);
  });
});

describe("cells align 1:1 with contractor columns", () => {
  it("preserves bid order and maps each rate to the right column", () => {
    const bids = [bid("b1", 1000), bid("b2", 2000)];
    const rates: MatrixRateInput[] = [
      { bid_id: "b1", boq_item_id: "item-1", quoted_rate: 100 },
      { bid_id: "b2", boq_item_id: "item-1", quoted_rate: 200 },
    ];
    const m = buildComparisonMatrix({ items, bids, rates });
    expect(m.rows[0].cells).toHaveLength(2);
    expect(m.rows[0].cells[0].rate).toBe(100);
    expect(m.rows[0].cells[1].rate).toBe(200);
  });
});
