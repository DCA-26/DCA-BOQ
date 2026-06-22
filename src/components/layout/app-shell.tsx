import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { createClient } from "@/lib/supabase/server";
import { buildSearchIndex } from "@/lib/search";
import { ROLE_LABELS } from "@/lib/roles";
import type { Profile } from "@/types/database";

// Authenticated chrome: a dark, role-aware sidebar (CLAUDE.md §9) holding the
// branding, navigation, and the signed-in identity + logout. The sidebar only
// shows routes this role may reach; the unread-notification count (RLS-scoped
// to this user) drives the badge on the Notifications item. On mobile the
// sidebar collapses into a slide-in drawer behind a slim top bar.
export async function AppShell({
  profile,
  children,
}: {
  profile: Profile;
  children: React.ReactNode;
}) {
  const supabase = createClient();
  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("is_read", false);
  const unreadCount = count ?? 0;

  // Org logo (if set on the Settings page) brands the sidebar; everyone reads it.
  const { data: org } = await supabase
    .from("organization_settings")
    .select("org_logo_url")
    .limit(1)
    .maybeSingle();
  const logoUrl = (org as { org_logo_url: string | null } | null)?.org_logo_url ?? null;

  // Global quick-search index for the top navbar (RLS-scoped to this user).
  const searchItems = await buildSearchIndex(profile.role);

  return (
    <div className="flex min-h-screen bg-muted/30">
      <Sidebar
        role={profile.role}
        roleLabel={ROLE_LABELS[profile.role]}
        fullName={profile.full_name}
        userId={profile.id}
        unreadCount={unreadCount}
        logoUrl={logoUrl}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          role={profile.role}
          roleLabel={ROLE_LABELS[profile.role]}
          fullName={profile.full_name}
          searchItems={searchItems}
        />
        {/* pt-14 on mobile clears the fixed top bar; reset on desktop. */}
        <main className="mx-auto w-full max-w-6xl px-4 pb-12 pt-[4.5rem] md:px-8 md:pt-8">
          <Breadcrumbs />
          {children}
        </main>
      </div>
    </div>
  );
}
