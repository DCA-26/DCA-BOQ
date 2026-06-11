"use server";

import { getAuthUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/audit";
import { setupSchema } from "@/lib/validations/settings";

export type ActionResult = { ok: true } | { ok: false; error: string };

// ---------------------------------------------------------------------------
// completeSetupAction — first-run bootstrap (CLAUDE.md §4). Creates the single
// organization_settings record AND the founding Admin profile for the acting
// auth user, then logs system_setup.
//
// SECURITY: there is no Admin to authorize this yet, so the gate is *system
// emptiness*: we re-check, server-side, that NO organization_settings row exists
// before doing anything. That makes setup runnable exactly once, on a virgin
// system. Any later caller is rejected. We also refuse if this user already has
// a profile (defensive; the wizard wouldn't have been shown).
// ---------------------------------------------------------------------------
export async function completeSetupAction(
  input: unknown,
): Promise<ActionResult> {
  const user = await getAuthUser();
  if (!user) return { ok: false, error: "You must be signed in to continue." };

  const parsed = setupSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid input.",
    };
  }
  const { org_name, full_name, phone, company_name } = parsed.data;

  const admin = createAdminClient();

  // Gate: system must be empty. Service-role count bypasses RLS for a true read.
  const { count: orgCount, error: countErr } = await admin
    .from("organization_settings")
    .select("id", { count: "exact", head: true });
  if (countErr) {
    return { ok: false, error: "Couldn't verify setup state. Please retry." };
  }
  if ((orgCount ?? 0) > 0) {
    return {
      ok: false,
      error: "Setup has already been completed for this organization.",
    };
  }

  // Defensive: this user shouldn't already have a profile.
  const { data: existingProfile } = await admin
    .from("profiles")
    .select("id")
    .eq("id", user.id)
    .maybeSingle();
  if (existingProfile) {
    return { ok: false, error: "Your account is already set up." };
  }

  // 1) Org settings (org name + INR default). Single row for the whole app.
  const { error: orgErr } = await admin.from("organization_settings").insert({
    org_name,
    default_currency: "INR",
  });
  if (orgErr) {
    return { ok: false, error: "Couldn't save organization settings. Retry." };
  }

  // 2) Founding Admin profile for the acting auth user.
  const { error: profileErr } = await admin.from("profiles").insert({
    id: user.id,
    full_name,
    email: user.email ?? "",
    role: "admin",
    company_name,
    phone,
    is_active: true,
  });
  if (profileErr) {
    return { ok: false, error: "Couldn't create your admin profile. Retry." };
  }

  // Activity feed (best-effort). Now that the profile exists, the actor's
  // RLS client satisfies performed_by = auth.uid().
  await logActivity(createClient(), {
    action: "system_setup",
    performedBy: user.id,
    performedByName: full_name,
    entityType: "organization",
    details: `Initialized ${org_name}`,
  });

  return { ok: true };
}
