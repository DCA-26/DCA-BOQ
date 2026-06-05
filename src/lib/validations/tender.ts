import { z } from "zod";

// Shared client + server schemas for Tenders (Step 10). Tender management is
// internal (admin/sr/jr with project access — RLS manages_tender, migration 7);
// server actions re-check the role. A tender is raised only from a FINALIZED BOQ
// (enforced in the create action). Contractors NEVER see rates — that is handled
// at the DB-view layer for the bid form (Step 11), never here.

// tender_status enum (migration 1).
export const TENDER_STATUSES = [
  "draft",
  "published",
  "under_evaluation",
  "awarded",
  "cancelled",
] as const;
export type TenderStatus = (typeof TENDER_STATUSES)[number];

export const TENDER_STATUS_LABELS: Record<TenderStatus, string> = {
  draft: "Draft",
  published: "Published",
  under_evaluation: "Under evaluation",
  awarded: "Awarded",
  cancelled: "Cancelled",
};

// invitation_status enum (migration 1).
export const INVITATION_STATUS_LABELS: Record<string, string> = {
  invited: "Invited",
  viewed: "Viewed",
  bid_submitted: "Bid submitted",
  declined: "Declined",
};

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, "Too long")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null));

// bid_bond_amount: numeric(14,2) >= 0, optional ("" → null).
const optionalAmount = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? null : v),
  z.coerce
    .number({ invalid_type_error: "Enter a valid amount" })
    .finite("Enter a valid amount")
    .nonnegative("Amount can't be negative")
    .max(999999999999.99, "Amount is too large")
    .nullable(),
);

// Editable tender fields (shared by create + update).
const tenderFields = {
  title: z.string().trim().min(2, "Title is required").max(200, "Too long"),
  description: optionalText(2000),
  site_visit_required: z.boolean().default(false),
  bid_bond_required: z.boolean().default(false),
  bid_bond_amount: optionalAmount,
  terms_conditions: optionalText(4000),
};

export const createTenderSchema = z.object({
  boq_id: z.string().uuid("Select a finalized BOQ"),
  ...tenderFields,
});
export type CreateTenderInput = z.infer<typeof createTenderSchema>;

export const updateTenderSchema = z.object({
  id: z.string().uuid("Invalid tender id"),
  ...tenderFields,
});
export type UpdateTenderInput = z.infer<typeof updateTenderSchema>;

// Publish: a future submission deadline is required. The client sends a
// datetime-local string; we validate it parses and is in the future.
export const publishTenderSchema = z.object({
  id: z.string().uuid("Invalid tender id"),
  submission_deadline: z
    .string()
    .trim()
    .min(1, "Set a submission deadline")
    .refine((v) => !Number.isNaN(Date.parse(v)), "Enter a valid date & time")
    .refine(
      (v) => new Date(v).getTime() > Date.now(),
      "The deadline must be in the future",
    ),
});
export type PublishTenderInput = z.infer<typeof publishTenderSchema>;

export const inviteContractorsSchema = z.object({
  tender_id: z.string().uuid("Invalid tender id"),
  contractor_ids: z
    .array(z.string().uuid())
    .min(1, "Select at least one contractor")
    .max(100),
});
export type InviteContractorsInput = z.infer<typeof inviteContractorsSchema>;

export const removeInvitationSchema = z.object({
  tender_id: z.string().uuid("Invalid tender id"),
  invitation_id: z.string().uuid("Invalid invitation id"),
});
export type RemoveInvitationInput = z.infer<typeof removeInvitationSchema>;

export const tenderIdSchema = z.object({
  id: z.string().uuid("Invalid tender id"),
});
export type TenderIdInput = z.infer<typeof tenderIdSchema>;

// Award L1 (Step 14): close the tender and award it to the chosen bid. The bid
// must be the lowest (L1) — or one of the tied-lowest, which the Sr picks
// manually (§12). The action re-validates the L1 constraint server-side.
export const awardTenderSchema = z.object({
  id: z.string().uuid("Invalid tender id"),
  bid_id: z.string().uuid("Select a bid to award"),
});
export type AwardTenderInput = z.infer<typeof awardTenderSchema>;
