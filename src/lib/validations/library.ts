import { z } from "zod";

// Shared client + server schemas and option lists for the Material Library.
// Add/edit is Admin + Sr. Architect only; Jr. Architect is read-only
// (enforced by RLS + server action role re-checks). See CLAUDE.md §3, §5.

// Categories must match the material_library.category CHECK constraint
// (migration 3). Note: no "Other" here (that's a section_type, not a category).
export const LIBRARY_CATEGORIES = [
  "Civil",
  "Electrical",
  "Plumbing",
  "Interior",
  "HVAC",
  "Fire Safety",
  "Finishing",
  "Landscaping",
] as const;
export type LibraryCategory = (typeof LIBRARY_CATEGORIES)[number];

// Allowed GST slabs (material_library.gst_percent CHECK).
export const GST_PERCENTS = [0, 5, 9, 12, 18, 28] as const;

// Suggestions only (free-text unit is allowed) — surfaced via <datalist>.
export const COMMON_UNITS = [
  "Cum", "Sqm", "Sqft", "Rmt", "Nos", "Kg", "Quintal", "MT",
  "Bag", "Litre", "Lump sum", "Day", "Set", "Pair", "Roll", "Coil",
] as const;

const categorySchema = z.enum(LIBRARY_CATEGORIES, {
  errorMap: () => ({ message: "Select a valid category" }),
});

const gstSchema = z.coerce
  .number({ invalid_type_error: "Select a valid GST %" })
  .refine((v) => (GST_PERCENTS as readonly number[]).includes(v), "Select a valid GST %");

// Optional text: trims, turns "" into null, caps length.
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, "Too long")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null));

// numeric(14,2) → max 999999999999.99. Store rupees, never float in app math.
const rateSchema = z.coerce
  .number({ invalid_type_error: "Enter a valid rate" })
  .finite("Enter a valid rate")
  .nonnegative("Rate can't be negative")
  .max(999999999999.99, "Rate is too large");

const baseFields = {
  item_name: z.string().trim().min(2, "Item name is required").max(200, "Too long"),
  category: categorySchema,
  sub_category: optionalText(120),
  unit: z.string().trim().min(1, "Unit is required").max(30, "Too long"),
  standard_rate: rateSchema,
  gst_percent: gstSchema,
  description: optionalText(1000),
};

export const createLibraryItemSchema = z.object(baseFields);
export type CreateLibraryItemInput = z.infer<typeof createLibraryItemSchema>;

// item_code is auto-generated (LIB-CAT-NNN trigger) and immutable; is_active is
// its own action — neither is editable here.
export const updateLibraryItemSchema = z.object({
  id: z.string().uuid("Invalid item id"),
  ...baseFields,
});
export type UpdateLibraryItemInput = z.infer<typeof updateLibraryItemSchema>;

export const setLibraryItemActiveSchema = z.object({
  id: z.string().uuid("Invalid item id"),
  is_active: z.boolean(),
});
export type SetLibraryItemActiveInput = z.infer<typeof setLibraryItemActiveSchema>;

// ---------------------------------------------------------------------------
// EXCEL / CSV IMPORT
// Same shape as a single create, but tolerant of how spreadsheets carry values:
// category may be any case ("civil" → "Civil"); rate/GST may arrive as text with
// ₹, commas or a trailing % ("28%", "1,250"). Everything still funnels through
// the SAME validators as the manual form, so an imported row can never bypass a
// rule the form enforces. The server re-runs this per row (defence-in-depth).
// ---------------------------------------------------------------------------
const CATEGORY_BY_LOWER = new Map(
  LIBRARY_CATEGORIES.map((c) => [c.toLowerCase(), c as string]),
);

// Strip currency/percent/grouping noise so z.coerce.number can read the value.
const stripNumeric = (v: unknown) =>
  typeof v === "string" ? v.replace(/[₹%,\s]/g, "") : v;

const importCategory = z.preprocess(
  (v) =>
    typeof v === "string"
      ? (CATEGORY_BY_LOWER.get(v.trim().toLowerCase()) ?? v.trim())
      : v,
  categorySchema,
);

export const importLibraryItemSchema = z.object({
  ...baseFields,
  category: importCategory,
  standard_rate: z.preprocess(stripNumeric, rateSchema),
  gst_percent: z.preprocess(stripNumeric, gstSchema),
});
export type ImportLibraryItemInput = z.infer<typeof importLibraryItemSchema>;

// Field keys the importer maps spreadsheet columns onto, plus accepted header
// aliases (normalised: lower-cased, non-alphanumerics removed). Shared so the
// client parser and any docs stay in lockstep with the schema.
export const IMPORT_FIELDS = [
  "item_name",
  "category",
  "sub_category",
  "unit",
  "standard_rate",
  "gst_percent",
  "description",
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];

export const IMPORT_HEADER_ALIASES: Record<string, ImportField> = {
  itemname: "item_name",
  item: "item_name",
  name: "item_name",
  category: "category",
  cat: "category",
  subcategory: "sub_category",
  subcat: "sub_category",
  unit: "unit",
  uom: "unit",
  standardrate: "standard_rate",
  rate: "standard_rate",
  defaultrate: "standard_rate",
  price: "standard_rate",
  gstpercent: "gst_percent",
  gstpercentage: "gst_percent",
  gst: "gst_percent",
  tax: "gst_percent",
  description: "description",
  desc: "description",
  notes: "description",
};

export const MAX_IMPORT_ROWS = 2000;
