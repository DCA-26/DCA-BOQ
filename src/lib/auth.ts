import "server-only";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ROLE_HOME, type Role } from "@/lib/roles";
import type { Profile } from "@/types/database";

// Returns the authenticated auth user (token revalidated) or null.
export async function getAuthUser() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

// Returns the signed-in user's profile row, or null if none.
export async function getProfile(): Promise<Profile | null> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  return (data as Profile) ?? null;
}

export interface AuthContext {
  userId: string;
  profile: Profile;
}

// Page/layout guard: requires a signed-in, ACTIVE user with a profile.
// Redirects (throws) otherwise. This is the authoritative server-side gate.
export async function requireAuth(): Promise<AuthContext> {
  const user = await getAuthUser();
  if (!user) redirect("/login");

  const profile = await getProfile();
  // No profile row => orphaned auth user (shouldn't happen; accounts are created
  // with a profile). Sign them out cleanly.
  if (!profile) redirect("/auth/signout?reason=no_profile");
  if (!profile.is_active) redirect("/auth/signout?reason=deactivated");

  return { userId: user.id, profile };
}

// Page guard for role-restricted routes. Authenticated + active + role allowed.
// Wrong role → bounced to their own home (no information leak about the page).
export async function requireRole(allowed: Role[]): Promise<AuthContext> {
  const ctx = await requireAuth();
  if (!allowed.includes(ctx.profile.role)) {
    redirect(ROLE_HOME[ctx.profile.role]);
  }
  return ctx;
}
