"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  createProjectSchema,
  updateProjectSchema,
  addTeamMemberSchema,
  removeTeamMemberSchema,
} from "@/lib/validations/project";

// Result shape returned to client components. Never leak SQL/stack traces —
// only friendly, specific messages (CLAUDE.md §10).
export type ActionResult = { ok: true } | { ok: false; error: string };
type CreateResult =
  | { ok: true; id: string }
  | { ok: false; error: string };

// Create = Admin + Sr. Architect (CLAUDE.md §3). Re-checked server-side; RLS
// (is_sr_or_admin + owns_project) is the real boundary, this is defence-in-depth.
const CAN_CREATE = ["admin", "sr_architect"] as const;

function friendly(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("duplicate") || m.includes("unique")) {
    return "That architect is already on this project's team.";
  }
  if (m.includes("row-level") || m.includes("policy") || m.includes("permission")) {
    return "You don't have permission to do that.";
  }
  if (m.includes("check constraint") && m.includes("date")) {
    return "End date can't be before the start date.";
  }
  if (m.includes("check constraint")) {
    return "Some values aren't allowed. Please review the form.";
  }
  return "Something went wrong. Please try again.";
}

// ---------------------------------------------------------------------------
// CREATE PROJECT — project_code is auto-generated (PROJ-YYYY-NNN trigger). A Sr.
// Architect always owns the project they create; an Admin chooses the owner.
// ---------------------------------------------------------------------------
export async function createProjectAction(
  input: unknown,
): Promise<CreateResult> {
  const { userId, profile } = await requireRole([...CAN_CREATE]);

  const parsed = createProjectSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { sr_architect_id, ...fields } = parsed.data;

  const supabase = createClient();

  // Resolve the owner. Sr → forced to self. Admin → must pick a valid, active
  // Senior Architect (RLS would allow any profile id; we keep it sane here).
  let ownerId = userId;
  if (profile.role === "admin") {
    if (!sr_architect_id) {
      return { ok: false, error: "Select a senior architect to own this project." };
    }
    const { data: owner } = await supabase
      .from("profiles")
      .select("id, role, is_active")
      .eq("id", sr_architect_id)
      .maybeSingle();
    if (!owner || owner.role !== "sr_architect" || !owner.is_active) {
      return { ok: false, error: "Choose an active Senior Architect as the owner." };
    }
    ownerId = sr_architect_id;
  }

  const { data, error } = await supabase
    .from("projects")
    .insert({ ...fields, sr_architect_id: ownerId })
    .select("id")
    .single();

  if (error || !data) {
    return { ok: false, error: friendly(error?.message ?? "create failed") };
  }

  revalidatePath("/projects");
  return { ok: true, id: data.id };
}

// ---------------------------------------------------------------------------
// UPDATE PROJECT — owning Sr (or Admin) only. RLS (owns_project) silently
// filters non-owners to 0 rows; we .select() to detect and report that.
// ---------------------------------------------------------------------------
export async function updateProjectAction(
  input: unknown,
): Promise<ActionResult> {
  await requireRole([...CAN_CREATE]);

  const parsed = updateProjectSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { id, ...fields } = parsed.data;

  const supabase = createClient();
  const { data, error } = await supabase
    .from("projects")
    .update(fields)
    .eq("id", id)
    .select("id");

  if (error) return { ok: false, error: friendly(error.message) };
  if (!data || data.length === 0) {
    return { ok: false, error: "You don't have permission to edit this project." };
  }

  revalidatePath("/projects");
  revalidatePath(`/projects/${id}`);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// ADD TEAM MEMBER — owning Sr/Admin assigns an EXISTING active Jr. Architect.
// Never creates accounts. RLS (owns_project) gates the insert.
// ---------------------------------------------------------------------------
export async function addTeamMemberAction(
  input: unknown,
): Promise<ActionResult> {
  const { userId } = await requireRole([...CAN_CREATE]);

  const parsed = addTeamMemberSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { project_id, user_id, role_in_project } = parsed.data;

  const supabase = createClient();

  // Only Junior Architects can be assigned to a project team (CLAUDE.md §3).
  const { data: member } = await supabase
    .from("profiles")
    .select("id, role, is_active")
    .eq("id", user_id)
    .maybeSingle();
  if (!member || member.role !== "jr_architect" || !member.is_active) {
    return { ok: false, error: "You can only assign active Junior Architects." };
  }

  const { error } = await supabase.from("project_team").insert({
    project_id,
    user_id,
    role_in_project,
    assigned_by: userId,
  });

  if (error) return { ok: false, error: friendly(error.message) };

  revalidatePath(`/projects/${project_id}`);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// REMOVE TEAM MEMBER — owning Sr/Admin only. RLS (owns_project) filters
// non-owners to 0 rows; we .select() to detect and report that.
// ---------------------------------------------------------------------------
export async function removeTeamMemberAction(
  input: unknown,
): Promise<ActionResult> {
  await requireRole([...CAN_CREATE]);

  const parsed = removeTeamMemberSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Invalid request." };
  }
  const { id, project_id } = parsed.data;

  const supabase = createClient();
  const { data, error } = await supabase
    .from("project_team")
    .delete()
    .eq("id", id)
    .select("id");

  if (error) return { ok: false, error: friendly(error.message) };
  if (!data || data.length === 0) {
    return { ok: false, error: "You don't have permission to do that." };
  }

  revalidatePath(`/projects/${project_id}`);
  return { ok: true };
}
