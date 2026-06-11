import { describe, it, expect } from "vitest";
import {
  round2,
  hasArea,
  lineItemAmounts,
  sectionTotal,
  boqTotals,
  bidLineAmount,
} from "@/lib/calc";

// =============================================================================
// Calculation engine (CLAUDE.md §6). These are the formulas the DB enforces via
// generated columns; this verifies the client preview produces identical numbers.
// =============================================================================

describe("round2", () => {
  it("rounds to two decimals (paise)", () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(1.004)).toBe(1.0);
    expect(round2(2.675)).toBe(2.68); // classic float-edge case
    expect(round2(100)).toBe(100);
  });
});

describe("hasArea", () => {
  it("is true only when both dimensions are present and positive", () => {
    expect(hasArea(2, 3)).toBe(true);
    expect(hasArea(2, null)).toBe(false);
    expect(hasArea(null, 3)).toBe(false);
    expect(hasArea(0, 3)).toBe(false);
    expect(hasArea(-1, 3)).toBe(false);
    expect(hasArea(undefined, undefined)).toBe(false);
  });
});

describe("lineItemAmounts — standard (quantity × rate)", () => {
  it("computes amount, gst and total", () => {
    // 10 Cum × ₹4,500, 18% GST
    const r = lineItemAmounts({ quantity: 10, rate: 4500, gstPercent: 18 });
    expect(r.amount).toBe(45000);
    expect(r.gstAmount).toBe(8100);
    expect(r.totalWithGst).toBe(53100);
  });

  it("handles 0% GST", () => {
    const r = lineItemAmounts({ quantity: 5, rate: 100, gstPercent: 0 });
    expect(r.amount).toBe(500);
    expect(r.gstAmount).toBe(0);
    expect(r.totalWithGst).toBe(500);
  });

  it("handles the 9% slab (added in the 3→6 GST expansion)", () => {
    // 8 × ₹2,500 = ₹20,000; 9% → ₹1,800
    const r = lineItemAmounts({ quantity: 8, rate: 2500, gstPercent: 9 });
    expect(r.amount).toBe(20000);
    expect(r.gstAmount).toBe(1800);
    expect(r.totalWithGst).toBe(21800);
  });

  it("rounds the base to paise before GST", () => {
    // 3 × 33.333 = 99.999 → 100.00; 5% → 5.00
    const r = lineItemAmounts({ quantity: 3, rate: 33.333, gstPercent: 5 });
    expect(r.amount).toBe(100);
    expect(r.gstAmount).toBe(5);
    expect(r.totalWithGst).toBe(105);
  });
});

describe("lineItemAmounts — interior/area (length × width × rate)", () => {
  it("uses the area formula when length & width are present", () => {
    // 4m × 3m = 12 sqm × ₹1,200, 12% GST
    const r = lineItemAmounts({
      quantity: 1,
      rate: 1200,
      gstPercent: 12,
      length: 4,
      width: 3,
    });
    expect(r.amount).toBe(14400);
    expect(r.gstAmount).toBe(1728);
    expect(r.totalWithGst).toBe(16128);
  });

  it("ignores quantity when area applies", () => {
    const withQty = lineItemAmounts({
      quantity: 99,
      rate: 1000,
      gstPercent: 0,
      length: 2,
      width: 2,
    });
    expect(withQty.amount).toBe(4000); // 2×2×1000, NOT ×99
  });

  it("falls back to qty × rate when only one dimension is given", () => {
    const r = lineItemAmounts({
      quantity: 7,
      rate: 10,
      gstPercent: 0,
      length: 5,
      width: null,
    });
    expect(r.amount).toBe(70);
  });
});

describe("sectionTotal & boqTotals", () => {
  const items = [
    { quantity: 10, rate: 4500, gstPercent: 18 }, // total 53,100
    { quantity: 1, rate: 1200, gstPercent: 12, length: 4, width: 3 }, // 16,128
    { quantity: 5, rate: 100, gstPercent: 0 }, // 500
  ];

  it("section total = Σ total_with_gst", () => {
    expect(sectionTotal(items)).toBe(53100 + 16128 + 500);
  });

  it("boqTotals splits subtotal / gst / grand", () => {
    const t = boqTotals(items);
    expect(t.subtotal).toBe(45000 + 14400 + 500);
    expect(t.totalGst).toBe(8100 + 1728 + 0);
    expect(t.grandTotal).toBe(t.subtotal + t.totalGst);
    expect(t.grandTotal).toBe(69728);
  });

  it("empty list totals to zero", () => {
    expect(boqTotals([])).toEqual({ subtotal: 0, totalGst: 0, grandTotal: 0 });
    expect(sectionTotal([])).toBe(0);
  });
});

describe("bidLineAmount", () => {
  it("quoted_amount = quoted_rate × quantity", () => {
    expect(bidLineAmount(4200, 10)).toBe(42000);
    expect(bidLineAmount(33.333, 3)).toBe(100);
  });
});
