// =============================================================================
// Calculation engine (CLAUDE.md §6) — the single, pure, dependency-free
// implementation of the line-item / section / grand-total formulas.
//
// The DATABASE is the source of truth: amount, gst_amount and total_with_gst are
// GENERATED columns, and section_total / grand_total are maintained by triggers
// (migration 1/5). This module exists so the CLIENT can show an instant on-screen
// preview that EXACTLY matches what the DB will compute — and so that logic is
// unit-tested in one place rather than re-implemented per component.
//
//   standard item:                 amount = quantity × rate
//   interior-type item (L & W):    amount = (length × width) × rate
//   common:                        gst_amount = amount × gst_percent / 100
//                                  total_with_gst = amount + gst_amount
//   section_total = Σ total_with_gst (items in section)
//   grand_total   = Σ section_total
// =============================================================================

// Money is numeric(14,2) in the DB — two decimal places (paise). Round the same
// way everywhere so the preview never drifts from the stored value.
export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export type LineItemInput = {
  quantity: number;
  rate: number;
  gstPercent: number;
  // Interior-type items price by area. When BOTH are present (> 0) the area
  // formula is used; otherwise it falls back to quantity × rate.
  length?: number | null;
  width?: number | null;
};

export type LineItemAmounts = {
  amount: number; // base value (qty×rate or area×rate), rounded to paise
  gstAmount: number;
  totalWithGst: number;
};

// True when an item should price by area: both dimensions present and positive.
export function hasArea(
  length?: number | null,
  width?: number | null,
): boolean {
  return (
    length != null &&
    width != null &&
    Number.isFinite(length) &&
    Number.isFinite(width) &&
    length > 0 &&
    width > 0
  );
}

// The §6 formula for a single line item. Mirrors the DB generated columns: GST
// is computed from the rounded `amount`, exactly as the generated column does.
export function lineItemAmounts(input: LineItemInput): LineItemAmounts {
  const rate = num(input.rate);
  const base = hasArea(input.length, input.width)
    ? num(input.length) * num(input.width) * rate
    : num(input.quantity) * rate;
  const amount = round2(base);
  const gstAmount = round2((amount * num(input.gstPercent)) / 100);
  const totalWithGst = round2(amount + gstAmount);
  return { amount, gstAmount, totalWithGst };
}

// Section total = Σ total_with_gst of its items.
export function sectionTotal(items: LineItemInput[]): number {
  return round2(
    items.reduce((sum, it) => sum + lineItemAmounts(it).totalWithGst, 0),
  );
}

// BOQ totals from a flat list of items: subtotal (Σ amount), GST (Σ gst_amount),
// grand total (Σ total_with_gst). Used for the live header preview.
export function boqTotals(items: LineItemInput[]): {
  subtotal: number;
  totalGst: number;
  grandTotal: number;
} {
  let subtotal = 0;
  let totalGst = 0;
  let grandTotal = 0;
  for (const it of items) {
    const a = lineItemAmounts(it);
    subtotal += a.amount;
    totalGst += a.gstAmount;
    grandTotal += a.totalWithGst;
  }
  return {
    subtotal: round2(subtotal),
    totalGst: round2(totalGst),
    grandTotal: round2(grandTotal),
  };
}

// Bid line amount (CLAUDE.md §6): quoted_amount = quoted_rate × quantity.
export function bidLineAmount(quotedRate: number, quantity: number): number {
  return round2(num(quotedRate) * num(quantity));
}

function num(v: number | null | undefined): number {
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}
