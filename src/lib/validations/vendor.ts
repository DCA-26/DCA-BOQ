import { z } from "zod";
import { BOQ_TYPES, BOQ_TYPE_LABELS, type BoqType } from "@/lib/validations/boq";

// A vendor (contractor) is classified by the trade domains it works in. These
// reuse the BOQ-type taxonomy (CLAUDE.md §7) so a vendor's specialization lines
// up 1:1 with the kind of BOQ/tender it can bid on.
export const TRADE_DOMAINS = BOQ_TYPES;
export type TradeDomain = BoqType;
export const TRADE_DOMAIN_LABELS = BOQ_TYPE_LABELS;

// A de-duplicated list of trade domains. Optional everywhere ("" → []), so a
// vendor can be created untagged and classified later.
export const specializationsSchema = z
  .array(z.enum(BOQ_TYPES))
  .max(TRADE_DOMAINS.length)
  .optional()
  .default([])
  .transform((v) => [...new Set(v)]);

// Inline "Add new vendor" from a tender: creates a contractor account AND
// invites it to the tender in one step. Admin + Sr. Architect only — re-checked
// server-side (relaxes the Admin-only account rule for contractors specifically,
// per the product decision; CLAUDE.md §3).
export const addVendorSchema = z.object({
  tender_id: z.string().uuid("Invalid tender id"),
  full_name: z
    .string()
    .trim()
    .min(2, "Vendor name is required")
    .max(120, "Too long"),
  email: z
    .string()
    .trim()
    .min(1, "Email is required")
    .email("Enter a valid email")
    .transform((v) => v.toLowerCase()),
  company_name: z
    .string()
    .trim()
    .max(120, "Too long")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  specializations: specializationsSchema,
});
export type AddVendorInput = z.infer<typeof addVendorSchema>;
