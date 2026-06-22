import { z } from "zod";

// Shared client + server schemas for the internal post-bid NEGOTIATION workspace
// (Admin + Sr. Architect only — RLS migration 20260617000001). A managing user
// picks a SUBMITTED bid and negotiates it down: a per-item negotiated_rate, plus
// two overall (column-level) levers — a % cascade and a lump-sum ₹ reduction on
// the total. The original bid is never modified; the negotiated figures are
// stored separately. The server re-checks role + tender access on every call.

export const NEGOTIATION_STATUSES = ["draft", "finalized"] as const;
export type NegotiationStatus = (typeof NEGOTIATION_STATUSES)[number];

export const NEGOTIATION_STATUS_LABELS: Record<NegotiationStatus, string> = {
  draft: "Draft",
  finalized: "Finalized",
};

const money = (label: string) =>
  z.coerce
    .number({ invalid_type_error: `Enter a valid ${label}` })
    .finite(`Enter a valid ${label}`)
    .nonnegative(`${label} can't be negative`)
    .max(999999999999.99, `${label} is too large`);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, "Too long")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null));

// One negotiated line. negotiated_amount is computed in the DB (rate × qty) and
// is NOT part of the payload.
const negotiationItemSchema = z.object({
  bid_item_id: z.string().uuid("Invalid bid item id"),
  boq_item_id: z.string().uuid("Invalid item id"),
  negotiated_rate: money("rate"),
  remarks: optionalText(500),
});

// Save (upsert) the whole negotiation for a (tender, bid). Creates the
// negotiation row if it doesn't exist yet, then replaces its items.
export const saveNegotiationSchema = z.object({
  tender_id: z.string().uuid("Invalid tender id"),
  bid_id: z.string().uuid("Select a bid to negotiate"),
  overall_discount_pct: z.coerce
    .number({ invalid_type_error: "Enter a valid percentage" })
    .finite("Enter a valid percentage")
    .min(0, "Percentage can't be negative")
    .max(100, "Percentage can't exceed 100"),
  overall_discount_amount: money("amount"),
  notes: optionalText(2000),
  items: z.array(negotiationItemSchema).max(1000),
});
export type SaveNegotiationInput = z.infer<typeof saveNegotiationSchema>;

// Finalize / re-open a negotiation.
export const setNegotiationStatusSchema = z.object({
  negotiation_id: z.string().uuid("Invalid negotiation id"),
  status: z.enum(NEGOTIATION_STATUSES),
});
export type SetNegotiationStatusInput = z.infer<typeof setNegotiationStatusSchema>;
