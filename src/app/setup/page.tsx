import { redirect } from "next/navigation";
import { getAuthUser, getProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { SetupWizard } from "@/components/setup/setup-wizard";

export const metadata = { title: "Set up — DCA ERP" };
export const dynamic = "force-dynamic";

// First-run setup (CLAUDE.md §4). Reachable only by an authenticated user who
// has no profile yet, on a system with no organization_settings. Anything else
// bounces away: signed-out → login, already-has-profile → dashboard, org
// already configured → access-pending.
export default async function SetupPage() {
  const user = await getAuthUser();
  if (!user) redirect("/login");

  const profile = await getProfile();
  if (profile) redirect("/dashboard");

  const supabase = createClient();
  const { count } = await supabase
    .from("organization_settings")
    .select("id", { count: "exact", head: true });
  if ((count ?? 0) > 0) redirect("/access-pending");

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <h1 className="text-xl font-bold tracking-tight">
            Welcome to DCA ERP
          </h1>
          <p className="text-sm text-muted-foreground">
            Let&apos;s set up your organization.
          </p>
        </div>
        <SetupWizard email={user.email ?? ""} />
      </div>
    </main>
  );
}
