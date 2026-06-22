import { z } from "zod";
import { ROLES } from "@/lib/roles";
import { specializationsSchema } from "@/lib/validations/vendor";

// Shared client + server schemas for Admin user management (system-level).
// Admin is the ONLY actor that creates/edits accounts (CLAUDE.md §3).

const roleSchema = z.enum(ROLES, {
  errorMap: () => ({ message: "Select a valid role" }),
});

// Optional text field: trims, turns "" into null.
const optionalText = z
  .string()
  .trim()
  .max(120, "Too long")
  .optional()
  .transform((v) => (v && v.length > 0 ? v : null));

export const createUserSchema = z.object({
  full_name: z.string().trim().min(2, "Full name is required").max(120, "Too long"),
  email: z
    .string()
    .trim()
    .min(1, "Email is required")
    .email("Enter a valid email")
    .transform((v) => v.toLowerCase()),
  role: roleSchema,
  // Admin sets an initial password the user can change later.
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(72, "Password is too long"),
  company_name: optionalText,
  phone: optionalText,
  // Trade domains — only meaningful for contractors; ignored for other roles.
  specializations: specializationsSchema,
});

export type CreateUserInput = z.infer<typeof createUserSchema>;

// Editing an existing account: identity fields + role, but NOT password
// (password resets are a separate concern) and NOT is_active (own action).
export const updateUserSchema = z.object({
  id: z.string().uuid("Invalid user id"),
  full_name: z.string().trim().min(2, "Full name is required").max(120, "Too long"),
  role: roleSchema,
  company_name: optionalText,
  phone: optionalText,
  specializations: specializationsSchema,
});

export type UpdateUserInput = z.infer<typeof updateUserSchema>;

// Self-service: any signed-in user editing their OWN profile. Identity fields
// only — never role, email, or is_active (those stay admin-only and are enforced
// again in the server action + RLS `role = my_role()` check). Contractors may
// also edit their trade domains; ignored for every other role.
export const updateOwnProfileSchema = z.object({
  full_name: z.string().trim().min(2, "Full name is required").max(120, "Too long"),
  company_name: optionalText,
  phone: optionalText,
  specializations: specializationsSchema,
});

export type UpdateOwnProfileInput = z.infer<typeof updateOwnProfileSchema>;

export const setUserActiveSchema = z.object({
  id: z.string().uuid("Invalid user id"),
  is_active: z.boolean(),
});

export type SetUserActiveInput = z.infer<typeof setUserActiveSchema>;
