import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Server-side sign-out (Route Handler can mutate cookies). Used by the guards in
// lib/auth.ts to evict deactivated / orphaned sessions, and available as a plain
// GET link. `reason` is forwarded so the login page can explain what happened.
export async function GET(request: Request) {
  const { origin, searchParams } = new URL(request.url);
  const reason = searchParams.get("reason");

  const supabase = createClient();
  await supabase.auth.signOut();

  const url = new URL("/login", origin);
  if (reason) url.searchParams.set("error", reason);
  return NextResponse.redirect(url);
}
