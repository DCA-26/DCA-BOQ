import { z } from "zod";

// Shared client + server schemas for contractor bids (Step 11). A contractor
// bids BLIND: they enter a quoted_rate per BOQ line item (item_name/unit/quantity
// only — they never see architect_rate or any total). quoted_amount is computed
// in the DB (trigger calc_quoted_amount = quoted_rate × boq_item.quantity) and is
// NEVER accepted from the client. RLS (migration 7) is the real boundary: a
// contractor writes only their own bid, and only to a tender they were invited
// to. These actions additionally enforce the published + before-deadline window
// and the draft → submitted lock.

export const BID_STATUSES = ["draft", "submitted", "withdrawn"] as const;
export type BidStatus = (typeof BID_STATUSES)[number];

export const BID_STATUS_LABELS: Record<BidStatus, string> = {
  draft: "Draft",
  submitted: "Submitted",
  withdrawn: "Withdrawn",
};

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, "Too long")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null));

// A single quoted line. quoted_amount is intentionally absent — the DB computes
// it. The rate is rupees, numeric(14,2) >= 0.
const bidItemSchema = z.object({
  boq_item_id: z.string().uuid(),
  quoted_rate: z.coerce
    .number({ invalid_type_error: "Enter a valid rate" })
    .finite("Enter a valid rate")
    .nonnegative("Rate can't be negative")
    .max(999999999999.99, "Rate is too large"),
  remarks: optionalText(1000),
});

// Save a draft: at least one line, up to a generous cap matching the BOQ size.
export const saveBidSchema = z.object({
  tender_id: z.string().uuid("Invalid tender id"),
  remarks: optionalText(2000),
  items: z.array(bidItemSchema).min(1, "Add at least one rate").max(2000),
});
export type SaveBidInput = z.infer<typeof saveBidSchema>;

// Submit reuses the same payload (save-then-lock in one call). Completeness —
// every BOQ item quoted with a positive rate — is enforced in the action against
// the tender's actual item set, not here (the client could omit rows).
export const submitBidSchema = saveBidSchema;
export type SubmitBidInput = z.infer<typeof submitBidSchema>;
