// =============================================================================
// Comparison Matrix model (Step 13, CLAUDE.md §12). Pure data → model — NO server
// imports, so it's shared by the Sr/Admin matrix page (render) and the export
// Route Handler (file generation), guaranteeing identical L1 / deviation logic.
//
// Rows are BOQ line items (architect_rate is the reference). Columns are each
// SUBMITTED bid. A cell compares the contractor's quoted_rate to the architect's
// rate; the column total is the bid's grand total. Lowest total = L1.
//
//   deviation% = (quoted_rate - architect_rate) / architect_rate * 100
//   green  : within ±5%      red : > +5% (over)      orange : < -5% (suspect low)
//   L1     : lowest grand total → highlighted + badge
//   tie    : equal lowest totals → both flagged "L1 (Tie)" (manual Sr selection)
// =============================================================================

export type DeviationBand = "green" | "red" | "orange" | "neutral";

export type MatrixCell = {
  rate: number | null;
  deviation: number | null; // percent, or null when not computable
  band: DeviationBand;
};

export type MatrixRow = {
  itemId: string;
  sectionName: string;
  itemName: string;
  unit: string;
  quantity: number;
  architectRate: number;
  cells: MatrixCell[]; // aligned 1:1 with `contractors`
};

export type MatrixContractor = {
  bidId: string;
  contractorId: string;
  name: string;
  company: string | null;
  total: number; // vendor_bids.total_quoted_amount (DB-maintained)
  submittedAt: string | null;
  isL1: boolean;
  isTie: boolean;
};

export type ComparisonMatrix = {
  contractors: MatrixContractor[];
  rows: MatrixRow[];
  architectRefTotal: number; // Σ architect_rate × quantity (same basis as bids)
  l1Total: number | null;
  hasTie: boolean;
};

export type MatrixItemInput = {
  id: string;
  section_name: string;
  item_name: string;
  unit: string;
  quantity: number;
  architect_rate: number;
};

export type MatrixBidInput = {
  id: string;
  contractor_id: string;
  name: string;
  company: string | null;
  total: number;
  submitted_at: string | null;
};

export type MatrixRateInput = {
  bid_id: string;
  boq_item_id: string;
  quoted_rate: number;
};

// Totals are numeric(14,2); compare on whole paise to avoid float wobble.
const TIE_EPSILON = 0.005;

function cellFor(architectRate: number, quotedRate: number | null): MatrixCell {
  if (quotedRate == null || architectRate <= 0) {
    return { rate: quotedRate, deviation: null, band: "neutral" };
  }
  const deviation = ((quotedRate - architectRate) / architectRate) * 100;
  let band: DeviationBand;
  if (deviation > 5) band = "red";
  else if (deviation < -5) band = "orange";
  else band = "green";
  return { rate: quotedRate, deviation, band };
}

export function buildComparisonMatrix(input: {
  items: MatrixItemInput[];
  bids: MatrixBidInput[];
  rates: MatrixRateInput[];
}): ComparisonMatrix {
  const { items, bids, rates } = input;

  // Lowest grand total = L1. Ties share the minimum within a paise.
  const minTotal = bids.length > 0 ? Math.min(...bids.map((b) => b.total)) : null;
  const isMin = (t: number) =>
    minTotal != null && Math.abs(t - minTotal) < TIE_EPSILON;
  const minHolders = bids.filter((b) => isMin(b.total));
  const hasTie = minHolders.length > 1;

  const contractors: MatrixContractor[] = bids.map((b) => ({
    bidId: b.id,
    contractorId: b.contractor_id,
    name: b.name,
    company: b.company,
    total: b.total,
    submittedAt: b.submitted_at,
    isL1: isMin(b.total),
    isTie: hasTie && isMin(b.total),
  }));

  const rateByKey = new Map<string, number>();
  for (const r of rates) rateByKey.set(`${r.bid_id}__${r.boq_item_id}`, r.quoted_rate);

  const rows: MatrixRow[] = items.map((it) => ({
    itemId: it.id,
    sectionName: it.section_name,
    itemName: it.item_name,
    unit: it.unit,
    quantity: it.quantity,
    architectRate: it.architect_rate,
    cells: bids.map((b) =>
      cellFor(it.architect_rate, rateByKey.get(`${b.id}__${it.id}`) ?? null),
    ),
  }));

  const architectRefTotal = items.reduce(
    (sum, it) => sum + it.architect_rate * it.quantity,
    0,
  );

  return { contractors, rows, architectRefTotal, l1Total: minTotal, hasTie };
}
