import { z } from "zod";

// Shared client + server schemas for the first-run setup wizard (CLAUDE.md §4)
// and the Admin-only Settings page (§11). Both touch the single
// organization_settings row; setup additionally bootstraps the admin profile.

// Currencies offered in the UI. INR is the product default (CLAUDE.md §2).
export const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED"] as const;
export type Currency = (typeof CURRENCIES)[number];

export const CURRENCY_LABELS: Record<Currency, string> = {
  INR: "Indian Rupee (₹)",
  USD: "US Dollar ($)",
  EUR: "Euro (€)",
  GBP: "Pound Sterling (£)",
  AED: "UAE Dirham (د.إ)",
};

// Optional text field: trims, turns "" into null.
const optionalText = z
  .string()
  .trim()
  .max(200, "Too long")
  .optional()
  .transform((v) => (v && v.length > 0 ? v : null));

// Optional email: trims, lowercases, validates only when present.
const optionalEmail = z
  .string()
  .trim()
  .max(200, "Too long")
  .optional()
  .transform((v) => (v && v.length > 0 ? v.toLowerCase() : null))
  .refine(
    (v) => v === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
    "Enter a valid email",
  );

const currencySchema = z.enum(CURRENCIES, {
  errorMap: () => ({ message: "Select a valid currency" }),
});

// ---------------------------------------------------------------------------
// First-run setup wizard. Step 1 = org name; Step 2 = admin profile. Currency
// defaults to INR. The acting auth user becomes the org's first Admin.
// ---------------------------------------------------------------------------
export const setupSchema = z.object({
  org_name: z
    .string()
    .trim()
    .min(2, "Organization name is required")
    .max(120, "Too long"),
  full_name: z
    .string()
    .trim()
    .min(2, "Your name is required")
    .max(120, "Too long"),
  phone: optionalText,
  company_name: optionalText,
});

export type SetupInput = z.infer<typeof setupSchema>;

// ---------------------------------------------------------------------------
// Settings page (Admin): edit org name, currency, and contact details.
// ---------------------------------------------------------------------------
export const orgSettingsSchema = z.object({
  org_name: z
    .string()
    .trim()
    .min(2, "Organization name is required")
    .max(120, "Too long"),
  default_currency: currencySchema,
  address: optionalText,
  phone: optionalText,
  email: optionalEmail,
});

export type OrgSettingsInput = z.infer<typeof orgSettingsSchema>;
