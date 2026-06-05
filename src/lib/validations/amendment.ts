import { z } from "zod";

// Shared client + server schemas for line-item negotiation (Step 12, CLAUDE.md
// §7 amendment rule). During the bid window a CONTRACTOR proposes a new rate on a
// single BOQ item they can see (item_name/unit/quantity only — they never see the
// architect_rate, which is captured server-side as original_rate). A managing
// Sr/Admin then accepts (surgically updating boq_items.architect_rate — NOT a new
// version snapshot) or declines. RLS (migration 8) is the real boundary:
//   - boq_amendments_insert: contractor role + an invitation exists + the tender
//     is published and before its submission deadline.
//   - boq_amendments_update: manages_tender (internal staff with project access).

export const AMENDMENT_STATUSES = ["pending", "accepted", "declined"] as const;
export type AmendmentStatus = (typeof AMENDMENT_STATUSES)[number];

export const AMENDMENT_STATUS_LABELS: Record<AmendmentStatus, string> = {
  pending: "Pending",
  accepted: "Accepted",
  declined: "Declined",
};

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, "Too long")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null));

// Contractor proposes a rate. proposed_rate is rupees, numeric(14,2) >= 0.
// original_rate is NOT part of the payload — it's snapshotted server-side from
// the (blind) architect_rate and never sent back to the contractor.
export const requestAmendmentSchema = z.object({
  tender_id: z.string().uuid("Invalid tender id"),
  boq_item_id: z.string().uuid("Invalid item id"),
  proposed_rate: z.coerce
    .number({ invalid_type_error: "Enter a valid rate" })
    .finite("Enter a valid rate")
    .nonnegative("Rate can't be negative")
    .max(999999999999.99, "Rate is too large"),
  justification: optionalText(1000),
});
export type RequestAmendmentInput = z.infer<typeof requestAmendmentSchema>;

// Sr/Admin resolution: accept (apply the rate) or decline, with an optional note.
export const resolveAmendmentSchema = z.object({
  amendment_id: z.string().uuid("Invalid amendment id"),
  decision: z.enum(["accepted", "declined"]),
  sr_response_note: optionalText(1000),
});
export type ResolveAmendmentInput = z.infer<typeof resolveAmendmentSchema>;
