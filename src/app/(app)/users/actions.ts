"use server";

import { revalidatePath } from "next/cache";
import { requireAuth, requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/audit";
import {
  createUserSchema,
  updateUserSchema,
  updateOwnProfileSchema,
  setUserActiveSchema,
} from "@/lib/validations/user";

// Result shape returned to client components. Never leak SQL/stack traces —
// only friendly, specific messages (CLAUDE.md §10).
export type ActionResult = { ok: true } | { ok: false; error: string };

// Map low-level Postgres/Supabase errors to friendly copy.
function friendly(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("already") && m.includes("registered")) {
    return "A user with this email already exists.";
  }
  if (m.includes("duplicate") || m.includes("unique")) {
    return "A user with this email already exists.";
  }
  if (m.includes("password")) {
    return "That password is not allowed. Use at least 8 characters.";
  }
  return "Something went wrong. Please try again.";
}

// ---------------------------------------------------------------------------
// CREATE — Admin only. The ONLY place new accounts are born (CLAUDE.md §3).
// Creates the auth user (service role) then its profile; rolls back the auth
// user if the profile insert fails, so we never leave an orphaned login.
// ---------------------------------------------------------------------------
export async function createUserAction(
  input: unknown,
): Promise<ActionResult> {
  // server-side re-check; never trust the client.
  const { userId: actorId, profile: actor } = await requireRole(["admin"]);

  const parsed = createUserSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { full_name, email, role, password, company_name, phone, specializations } =
    parsed.data;

  const admin = createAdminClient();

  // 1) Create the auth user (email pre-confirmed; Admin vouches for the account).
  const { data: created, error: authErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name },
  });

  if (authErr || !created.user) {
    return { ok: false, error: friendly(authErr?.message ?? "create failed") };
  }

  const userId = created.user.id;

  // 2) Create the matching profile row.
  const { error: profileErr } = await admin.from("profiles").insert({
    id: userId,
    full_name,
    email,
    role,
    company_name,
    phone,
    // Only contractors carry trade domains; store [] for everyone else.
    specializations: role === "contractor" ? specializations : [],
    is_active: true,
  });

  if (profileErr) {
    // Roll back the orphaned auth user so the email can be reused.
    await admin.auth.admin.deleteUser(userId);
    return { ok: false, error: friendly(profileErr.message) };
  }

  // Activity feed. Logged via the actor's RLS client (performed_by = auth.uid()).
  await logActivity(createClient(), {
    action: "user_created",
    performedBy: actorId,
    performedByName: actor.full_name,
    entityType: "user",
    entityId: userId,
    details: `Created ${full_name} (${role})`,
  });

  revalidatePath("/users");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// UPDATE — Admin edits identity fields + role. Password is not touched here.
// ---------------------------------------------------------------------------
export async function updateUserAction(
  input: unknown,
): Promise<ActionResult> {
  const { userId: actorId } = await requireRole(["admin"]);

  const parsed = updateUserSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { id, full_name, role, company_name, phone, specializations } = parsed.data;

  // Guard: an admin cannot demote their own account (avoids self-lockout from
  // the admin tools). Re-checked here on the server, not just hidden in the UI.
  if (id === actorId && role !== "admin") {
    return { ok: false, error: "You cannot change your own role." };
  }

  const admin = createAdminClient();
  const { error } = await admin
    .from("profiles")
    .update({
      full_name,
      role,
      company_name,
      phone,
      specializations: role === "contractor" ? specializations : [],
    })
    .eq("id", id);

  if (error) return { ok: false, error: friendly(error.message) };

  // Keep auth metadata name in sync (used by OAuth display, emails).
  await admin.auth.admin.updateUserById(id, {
    user_metadata: { full_name },
  });

  revalidatePath("/users");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// UPDATE OWN PROFILE — self-service, available to EVERY signed-in role. Edits
// only identity fields (name/phone/company, + contractor trade domains). Role,
// email and is_active are untouched. Runs under the caller's OWN RLS session
// (not the service role): `profiles_update_self` restricts the write to their
// own row and pins `role = my_role()`, so this can't be used to self-promote.
// ---------------------------------------------------------------------------
export async function updateOwnProfileAction(
  input: unknown,
): Promise<ActionResult> {
  // Any authenticated, active user with a profile (server re-check).
  const { userId, profile } = await requireAuth();

  const parsed = updateOwnProfileSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { full_name, company_name, phone, specializations } = parsed.data;

  const supabase = createClient();
  const { error } = await supabase
    .from("profiles")
    .update({
      full_name,
      company_name,
      phone,
      // Only contractors carry trade domains; don't disturb others' (always []).
      ...(profile.role === "contractor" ? { specializations } : {}),
    })
    .eq("id", userId);

  if (error) return { ok: false, error: friendly(error.message) };

  // Keep auth metadata name in sync (OAuth display, emails). updateUser acts on
  // the current session's user — no service role needed.
  await supabase.auth.updateUser({ data: { full_name } });

  revalidatePath("/profile");
  revalidatePath("/users");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// ACTIVATE / DEACTIVATE — accounts are never deleted, only toggled. A
// deactivated user is signed out at the guard on their next request.
// ---------------------------------------------------------------------------
export async function setUserActiveAction(
  input: unknown,
): Promise<ActionResult> {
  const { userId: actorId } = await requireRole(["admin"]);

  const parsed = setUserActiveSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Invalid request." };
  }
  const { id, is_active } = parsed.data;

  // Guard: never let an admin deactivate themselves (lockout risk).
  if (id === actorId && !is_active) {
    return { ok: false, error: "You cannot deactivate your own account." };
  }

  const admin = createAdminClient();
  const { error } = await admin
    .from("profiles")
    .update({ is_active })
    .eq("id", id);

  if (error) return { ok: false, error: friendly(error.message) };

  // Optionally also block the auth user so existing sessions can't refresh.
  // ban_duration "none" lifts a ban; a long ban effectively disables login.
  await admin.auth.admin.updateUserById(id, {
    ban_duration: is_active ? "none" : "876000h", // ~100 years
  });

  revalidatePath("/users");
  return { ok: true };
}
