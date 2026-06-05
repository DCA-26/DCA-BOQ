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

// BOQ workflow statuses (boq_status enum, migration 1). Editor is draft-only in
// Step 6; the full state machine lands in Step 7.
export const BOQ_STATUSES = [
  "draft",
  "internal_review",
  "client_dispatched",
  "revision_required",
  "finalized",
] as const;
export type BoqStatus = (typeof BOQ_STATUSES)[number];

export const BOQ_STATUS_LABELS: Record<BoqStatus, string> = {
  draft: "Draft",
  internal_review: "Internal review",
  client_dispatched: "With client",
  revision_required: "Revision required",
  finalized: "Finalized",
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
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, "Too long")
    .optional()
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
// Workflow transitions (Step 7). The status state machine (CLAUDE.md §7):
//   jr/sr/admin: draft → internal_review        (submit; writes version v1+)
//   sr/admin:    internal_review → client_dispatched   (approve & dispatch)
//                revision_required → client_dispatched  (re-dispatch after edits)
//                internal_review → draft        (reject; revision_count++)
//                revision_required → draft       (re-open to edit)
// Client transitions (approve / request revision) live in the client portal (Step 8).
// Server actions re-check role AND the exact source status before transitioning.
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

export const submitBoqSchema = z.object({
  boq_id: z.string().uuid("Invalid BOQ id"),
});
export type SubmitBoqInput = z.infer<typeof submitBoqSchema>;

export const dispatchBoqSchema = z.object({
  boq_id: z.string().uuid("Invalid BOQ id"),
  client_name: z.string().trim().min(2, "Client name is required").max(120, "Too long"),
  client_email: requiredEmail,
  validity_days: validityDaysSchema,
  message: optionalText(2000),
});
export type DispatchBoqInput = z.infer<typeof dispatchBoqSchema>;

// Reject (from internal_review) or re-open (from revision_required). A note is
// always required so the Jr/team know why it came back.
export const returnBoqSchema = z.object({
  boq_id: z.string().uuid("Invalid BOQ id"),
  note: z.string().trim().min(3, "Add a short note explaining the change").max(2000, "Too long"),
});
export type ReturnBoqInput = z.infer<typeof returnBoqSchema>;

// ---------------------------------------------------------------------------
// Client portal transitions (Step 8). The email-matched client acts on their
// own dispatched BOQ (CLAUDE.md §3, §7):
//   client: client_dispatched → finalized            (approve)
//   client: client_dispatched → revision_required     (request revision)
// RLS `boqs_update_client` (migration 4) is the real boundary; the server action
// re-checks role === 'client' AND the exact source status (client_dispatched).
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
