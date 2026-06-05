// Display formatters. Project conventions (CLAUDE.md §2):
//   Currency: ₹ XX,XX,XXX (Indian grouping)   Dates: DD MMM YYYY

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

// DD MMM YYYY (e.g. "05 Jun 2026"). Accepts an ISO string or Date.
export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  const day = String(d.getDate()).padStart(2, "0");
  return `${day} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

// ₹ with Indian digit grouping. Input is rupees (number). Whole rupees by
// default; pass showPaise to keep two decimals.
export function formatINR(
  amount: number | null | undefined,
  showPaise = false,
): string {
  if (amount == null || Number.isNaN(amount)) return "—";
  const formatted = amount.toLocaleString("en-IN", {
    minimumFractionDigits: showPaise ? 2 : 0,
    maximumFractionDigits: showPaise ? 2 : 0,
  });
  return `₹ ${formatted}`;
}
