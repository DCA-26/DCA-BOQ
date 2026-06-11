import { z } from "zod";

// Shared client + server schemas + option lists for Projects and project-level
// team management. Create = Admin + Sr. Architect; edit/team = owning Sr + Admin
// (RLS owns_project). Sr assigns EXISTING Jr. Architects — never creates
// accounts (CLAUDE.md §3, §5). project_status enum from migration 1.

// project_status enum (CLAUDE.md §7 — 6 states). Ordered by lifecycle.
export const PROJECT_STATUSES = [
  "draft",
  "active",
  "on_hold",
  "completed",
  "cancelled",
  "archived",
] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  draft: "Draft",
  active: "Active",
  on_hold: "On hold",
  completed: "Completed",
  cancelled: "Cancelled",
  archived: "Archived",
};

// project_type enum (CLAUDE.md §7 — fixed 6-value list, no free text).
export const PROJECT_TYPES = [
  "residential",
  "commercial",
  "industrial",
  "institutional",
  "mixed_use",
  "other",
] as const;
export type ProjectType = (typeof PROJECT_TYPES)[number];

export const PROJECT_TYPE_LABELS: Record<ProjectType, string> = {
  residential: "Residential",
  commercial: "Commercial",
  industrial: "Industrial",
  institutional: "Institutional",
  mixed_use: "Mixed-use",
  other: "Other",
};

// Renders a stored project_type value as its display label (raw value as a safe
// fallback). Accepts the loosely-typed string|null the DB query hands back.
export function projectTypeLabel(
  v: string | null | undefined,
): string | null {
  if (!v) return null;
  return (PROJECT_TYPE_LABELS as Record<string, string>)[v] ?? v;
}

const statusSchema = z.enum(PROJECT_STATUSES, {
  errorMap: () => ({ message: "Select a valid status" }),
});

// Optional text: trims, "" → null, caps length.
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, "Too long")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null));

// Optional project_type: "" / omitted → null; otherwise must be one of the
// six enum values (mirrors the DB project_type column).
const optionalProjectType = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v && v.length > 0 ? v : null))
  .refine(
    (v) => v === null || (PROJECT_TYPES as readonly string[]).includes(v),
    "Select a valid project type",
  );

// Optional client email: "" / omitted → null; otherwise must look like an email.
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

// Optional date (HTML date input → YYYY-MM-DD); "" / omitted → null.
const optionalDate = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v && v.length > 0 ? v : null))
  .refine(
    (v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v),
    "Enter a valid date",
  );

// Optional budget — numeric(14,2), never float in app math. "" → null.
const optionalBudget = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? null : v),
  z.coerce
    .number({ invalid_type_error: "Enter a valid budget" })
    .finite("Enter a valid budget")
    .nonnegative("Budget can't be negative")
    .max(999999999999.99, "Budget is too large")
    .nullable(),
);

const projectBase = {
  name: z.string().trim().min(2, "Project name is required").max(200, "Too long"),
  description: optionalText(2000),
  location: optionalText(200),
  type: optionalProjectType,
  status: statusSchema,
  client_email: optionalEmail,
  client_name: optionalText(120),
  budget_estimate: optionalBudget,
  start_date: optionalDate,
  end_date: optionalDate,
};

// End-date cannot precede start-date (mirrors the DB CHECK).
const endAfterStart = (d: { start_date: string | null; end_date: string | null }) =>
  !(d.start_date && d.end_date) || d.end_date >= d.start_date;

// sr_architect_id is only honoured for Admins (they choose the owner). For a
// Sr. Architect the server forces the owner to themselves regardless of input.
export const createProjectSchema = z
  .object({
    ...projectBase,
    sr_architect_id: z.string().uuid("Select a valid owner").optional(),
  })
  .refine(endAfterStart, {
    message: "End date can't be before the start date",
    path: ["end_date"],
  });
export type CreateProjectInput = z.infer<typeof createProjectSchema>;

// Owner is not reassigned here (rare; keeps edit simple).
export const updateProjectSchema = z
  .object({ id: z.string().uuid("Invalid project id"), ...projectBase })
  .refine(endAfterStart, {
    message: "End date can't be before the start date",
    path: ["end_date"],
  });
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;

export const addTeamMemberSchema = z.object({
  project_id: z.string().uuid("Invalid project id"),
  user_id: z.string().uuid("Select an architect to assign"),
  role_in_project: optionalText(80),
});
export type AddTeamMemberInput = z.infer<typeof addTeamMemberSchema>;

export const removeTeamMemberSchema = z.object({
  id: z.string().uuid("Invalid member id"),
  project_id: z.string().uuid("Invalid project id"),
});
export type RemoveTeamMemberInput = z.infer<typeof removeTeamMemberSchema>;
