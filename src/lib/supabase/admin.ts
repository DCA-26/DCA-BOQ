import "server-only";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_SERVICE_ROLE_KEY, SUPABASE_URL } from "@/lib/env";

// Service-role client — BYPASSES RLS. Use ONLY in trusted server code (e.g. the
// Admin user-management actions in Step 3) and ONLY after re-checking the
// caller's role server-side. Never import this into a client component.
export function createAdminClient() {
  return createSupabaseClient(SUPABASE_URL(), SUPABASE_SERVICE_ROLE_KEY(), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
