import { z } from "zod";

// Shared client + server schemas and option lists for the BOQ Editor (Step 6).
// Editing is internal-only (admin/sr/jr with project access — RLS can_edit_boq);
// server actions re-check the role and the BOQ's draft status. Money columns
// (amount/gst_amount/total_with_gst) are GENERATED in the DB and are never sent
// from the client — the client computes them only for live preview (CLAUDE.md §6,§10).

// Section types — must match the section_type enum (migration 1).
export const SECTION_TYPES = [
  "Civil",
  "Electrical",
  "Plumbing",
  "Interior",
  "HVAC",
  "Fire Safety",
  "Finishing",
  "Landscaping",
  "Other",
] as const;
export type SectionType = (typeof SECTION_TYPES)[number];

// Section types that price by area (length × width × rate) instead of qty × rate.
// The DB ultimately keys off the presence of length & width, but the editor uses
// this list to decide which inputs to show. See CLAUDE.md §6.
export const AREA_SECTION_TYPES: readonly SectionType[] = ["Interior"];
export function isAreaSection(type: string | null | undefined): boolean {
  return !!type && (AREA_SECTION_TYPES as readonly string[]).includes(type);
}

// BOQ workflow statuses — the 7-state machine (CLAUDE.md §9). Listed in lifecycle
// order. `sr_approved` is the explicit intermediate between Sr approval and the
// separate dispatch-to-client step; `client_revision` is the client's change
// request, distinct from the Sr's `revision_required`.
export const BOQ_STATUSES = [
  "draft",
  "pending_sr_review",
  "revision_required",
  "sr_approved",
  "client_review",
  "client_revision",
  "client_approved",
] as const;
export type BoqStatus = (typeof BOQ_STATUSES)[number];

export const BOQ_STATUS_LABELS: Record<BoqStatus, string> = {
  draft: "Draft",
  pending_sr_review: "Pending approval",
  revision_required: "Revision required",
  sr_approved: "Approved (internal)",
  client_review: "With client",
  client_revision: "Client revision",
  client_approved: "Approved",
};

// BOQ classification (CLAUDE.md §6, §7). boq_type is required at creation;
// boq_mode defaults to "detailed". Both back the boq_type/boq_mode DB enums.
export const BOQ_TYPES = [
  "civil",
  "electrical",
  "plumbing",
  "interior",
  "hvac",
  "fire_safety",
  "finishing",
  "landscaping",
  "other",
] as const;
export type BoqType = (typeof BOQ_TYPES)[number];

export const BOQ_TYPE_LABELS: Record<BoqType, string> = {
  civil: "Civil",
  electrical: "Electrical",
  plumbing: "Plumbing",
  interior: "Interior",
  hvac: "HVAC",
  fire_safety: "Fire Safety",
  finishing: "Finishing",
  landscaping: "Landscaping",
  other: "Other",
};

export const BOQ_MODES = ["detailed", "lump_sum", "schedule_of_rates"] as const;
export type BoqMode = (typeof BOQ_MODES)[number];

export const BOQ_MODE_LABELS: Record<BoqMode, string> = {
  detailed: "Detailed",
  lump_sum: "Lump Sum",
  schedule_of_rates: "Schedule of Rates",
};

// Allowed GST slabs (boq_items.gst_percent CHECK).
export const GST_PERCENTS = [0, 5, 9, 12, 18, 28] as const;

// Unit suggestions (free-text allowed) — surfaced via <datalist>.
export const COMMON_UNITS = [
  "Cum", "Sqm", "Sqft", "Rmt", "Nos", "Kg", "Quintal", "MT",
  "Bag", "Litre", "Lump sum", "Day", "Set", "Pair", "Roll", "Coil",
] as const;

// ---------------------------------------------------------------------------
// Reusable field schemas
// ---------------------------------------------------------------------------
// Backs nullable text columns (TS `string | null`). Must accept null as well as
// undefined: the BOQ editor sends item_code/etc. as `null` for items without one
// (e.g. manually-added rows), and a string-only `.optional()` would reject the
// whole save batch with "Expected string, received null".
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, "Too long")
    .nullish()
    .transform((v) => (v && v.length > 0 ? v : null));

const sectionTypeSchema = z.enum(SECTION_TYPES, {
  errorMap: () => ({ message: "Select a valid section type" }),
});

const gstSchema = z.coerce
  .number({ invalid_type_error: "Select a valid GST %" })
  .refine(
    (v) => (GST_PERCENTS as readonly number[]).includes(v),
    "Select a valid GST %",
  );

// quantity: numeric(14,3) >= 0.
const quantitySchema = z.coerce
  .number({ invalid_type_error: "Enter a valid quantity" })
  .finite("Enter a valid quantity")
  .nonnegative("Quantity can't be negative")
  .max(99999999999.999, "Quantity is too large");

// rate: numeric(14,2) >= 0.
const rateSchema = z.coerce
  .number({ invalid_type_error: "Enter a valid rate" })
  .finite("Enter a valid rate")
  .nonnegative("Rate can't be negative")
  .max(999999999999.99, "Rate is too large");

// length / width: numeric(14,3), DB CHECK requires > 0 when present. "" → null.
const optionalDimension = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? null : v),
  z.coerce
    .number({ invalid_type_error: "Enter a valid measurement" })
    .finite("Enter a valid measurement")
    .positive("Must be greater than 0")
    .max(99999999999.999, "Measurement is too large")
    .nullable(),
);

const validityDaysSchema = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? null : v),
  z.coerce
    .number({ invalid_type_error: "Enter a valid number of days" })
    .int("Whole days only")
    .positive("Must be at least 1 day")
    .max(3650, "That's too long")
    .nullable(),
);

const optionalEmail = z
  .string()
  .trim()
  .max(200, "Too long")
  .optional()
  .transform((v) => (v && v.length > 0 ? v.toLowerCase() : null))
  .refine(
    (v) => v === null || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v),
    "Enter a valid client email",
  );

// ---------------------------------------------------------------------------
// BOQ header
// ---------------------------------------------------------------------------
export const createBoqSchema = z.object({
  project_id: z.string().uuid("Select a project"),
  title: z.string().trim().min(2, "Title is required").max(200, "Too long"),
  boq_type: z.enum(BOQ_TYPES, {
    errorMap: () => ({ message: "Select a BOQ type" }),
  }),
  boq_mode: z.enum(BOQ_MODES).default("detailed"),
  description: optionalText(2000),
});
export type CreateBoqInput = z.infer<typeof createBoqSchema>;

// Header fields the editor can change while drafting. Status, totals, numbers
// and review/dispatch fields are NOT editable here.
const headerFields = {
  title: z.string().trim().min(2, "Title is required").max(200, "Too long"),
  description: optionalText(2000),
  client_name: optionalText(120),
  client_email: optionalEmail,
  terms_conditions: optionalText(4000),
  validity_days: validityDaysSchema,
};

export const updateBoqHeaderSchema = z.object({
  id: z.string().uuid("Invalid BOQ id"),
  ...headerFields,
});
export type UpdateBoqHeaderInput = z.infer<typeof updateBoqHeaderSchema>;

// ---------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------
export const addSectionSchema = z.object({
  boq_id: z.string().uuid("Invalid BOQ id"),
  section_type: sectionTypeSchema,
  section_name: z.string().trim().min(1, "Section name is required").max(160, "Too long"),
  display_order: z.coerce.number().int().min(0).optional(),
});
export type AddSectionInput = z.infer<typeof addSectionSchema>;

export const deleteSectionSchema = z.object({
  id: z.string().uuid("Invalid section id"),
  boq_id: z.string().uuid("Invalid BOQ id"),
});
export type DeleteSectionInput = z.infer<typeof deleteSectionSchema>;

// ---------------------------------------------------------------------------
// Items — generated money columns are never part of any input.
// ---------------------------------------------------------------------------
const itemFields = {
  item_name: z.string().trim().min(1, "Item name is required").max(200, "Too long"),
  unit: z.string().trim().min(1, "Unit is required").max(30, "Too long"),
  quantity: quantitySchema,
  architect_rate: rateSchema,
  gst_percent: gstSchema,
  length: optionalDimension,
  width: optionalDimension,
  short_description: optionalText(300),
  detailed_description: optionalText(2000),
  remarks: optionalText(500),
  library_item_id: z.string().uuid().nullable().optional().transform((v) => v ?? null),
  item_code: optionalText(40),
  display_order: z.coerce.number().int().min(0).optional(),
};

export const addItemSchema = z.object({
  boq_id: z.string().uuid("Invalid BOQ id"),
  section_id: z.string().uuid("Invalid section id"),
  ...itemFields,
});
export type AddItemInput = z.infer<typeof addItemSchema>;

export const deleteItemSchema = z.object({
  id: z.string().uuid("Invalid item id"),
  boq_id: z.string().uuid("Invalid BOQ id"),
});
export type DeleteItemInput = z.infer<typeof deleteItemSchema>;

export const deleteBoqSchema = z.object({
  id: z.string().uuid("Invalid BOQ id"),
});
export type DeleteBoqInput = z.infer<typeof deleteBoqSchema>;

// ---------------------------------------------------------------------------
// Bulk save (autosave + manual Save). Rows already exist (created via add* on
// the server), so this only UPDATEs existing sections/items by id and the BOQ
// header. Inserts/deletes go through their dedicated actions.
// ---------------------------------------------------------------------------
export const saveBoqSchema = z.object({
  boq_id: z.string().uuid("Invalid BOQ id"),
  header: z.object(headerFields),
  sections: z
    .array(
      z.object({
        id: z.string().uuid(),
        section_type: sectionTypeSchema,
        section_name: z.string().trim().min(1).max(160),
        display_order: z.coerce.number().int().min(0),
      }),
    )
    .max(200),
  items: z
    .array(
      z.object({
        id: z.string().uuid(),
        section_id: z.string().uuid(),
        ...itemFields,
      }),
    )
    .max(2000),
});
export type SaveBoqInput = z.infer<typeof saveBoqSchema>;

// ---------------------------------------------------------------------------
// Workflow transitions — the internal half of the 7-state machine (CLAUDE.md §9):
//   jr/sr/admin: draft → pending_sr_review                       (submit; v1+)
//                revision_required|client_revision → pending_sr_review (resubmit)
//   sr/admin:    pending_sr_review → sr_approved                 (approve)
//                pending_sr_review → revision_required            (request revision)
//                sr_approved → client_review                      (send to client)
// Client transitions (approve → client_approved / request revision → client_revision)
// live in the client portal. Server actions re-check role AND the exact source
// status before transitioning.
// ---------------------------------------------------------------------------

// A required email for dispatch (the client must be addressable).
const requiredEmail = z
  .string()
  .trim()
  .min(1, "Client email is required")
  .max(200, "Too long")
  .transform((v) => v.toLowerCase())
  .refine(
    (v) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v),
    "Enter a valid client email",
  );

// Submit (draft) and resubmit (revision_required|client_revision) both target
// pending_sr_review — same payload.
export const submitBoqSchema = z.object({
  boq_id: z.string().uuid("Invalid BOQ id"),
});
export type SubmitBoqInput = z.infer<typeof submitBoqSchema>;

// Sr/Admin approve: pending_sr_review → sr_approved. No payload beyond the id.
export const srApproveBoqSchema = z.object({
  boq_id: z.string().uuid("Invalid BOQ id"),
});
export type SrApproveBoqInput = z.infer<typeof srApproveBoqSchema>;

export const dispatchBoqSchema = z.object({
  boq_id: z.string().uuid("Invalid BOQ id"),
  client_name: z.string().trim().min(2, "Client name is required").max(120, "Too long"),
  client_email: requiredEmail,
  validity_days: validityDaysSchema,
  message: optionalText(2000),
});
export type DispatchBoqInput = z.infer<typeof dispatchBoqSchema>;

// Sr/Admin request a revision: pending_sr_review → revision_required. A note is
// always required so the Jr knows what to change before resubmitting.
export const requestBoqRevisionSchema = z.object({
  boq_id: z.string().uuid("Invalid BOQ id"),
  note: z.string().trim().min(3, "Add a short note explaining the change").max(2000, "Too long"),
});
export type RequestBoqRevisionInput = z.infer<typeof requestBoqRevisionSchema>;

// ---------------------------------------------------------------------------
// Client portal transitions. The email-matched client acts on their own BOQ
// while it is with them for review (CLAUDE.md §3, §9):
//   client: client_review → client_approved          (approve)
//   client: client_review → client_revision           (request revision)
// RLS `boqs_update_client` is the real boundary; the server action re-checks
// role === 'client' AND the exact source status (client_review).
// ---------------------------------------------------------------------------
export const approveBoqSchema = z.object({
  boq_id: z.string().uuid("Invalid BOQ id"),
});
export type ApproveBoqInput = z.infer<typeof approveBoqSchema>;

// Request revision: an overall note (required so the team has context) plus
// optional per-item remarks written to boq_item_remarks.
export const requestRevisionSchema = z.object({
  boq_id: z.string().uuid("Invalid BOQ id"),
  note: z
    .string()
    .trim()
    .min(5, "Please describe what you'd like changed")
    .max(2000, "Too long"),
  item_remarks: z
    .array(
      z.object({
        boq_item_id: z.string().uuid(),
        remark: z.string().trim().min(1).max(1000, "Remark is too long"),
      }),
    )
    .max(2000)
    .optional()
    .default([]),
});
export type RequestRevisionInput = z.infer<typeof requestRevisionSchema>;
