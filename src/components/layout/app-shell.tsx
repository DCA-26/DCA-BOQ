import Link from "next/link";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { AppNav } from "@/components/layout/app-nav";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABELS } from "@/lib/roles";
import type { Profile } from "@/types/database";

// Authenticated chrome: a top header (identity + sign-out) plus the role-aware
// navigation (CLAUDE.md §9). The nav is a left sidebar on desktop and a
// horizontal, scrollable strip on mobile — both driven by the same AppNav,
// which only shows routes the role may reach. The unread-notification count
// (RLS-scoped to this user) drives the badge on the Notifications item.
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

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b bg-card">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
          <Link href="/dashboard" className="font-semibold tracking-tight">
            DCA <span className="text-muted-foreground">ERP</span>
          </Link>
          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <div className="text-sm font-medium leading-tight">
                {profile.full_name}
              </div>
              <div className="text-xs text-muted-foreground leading-tight">
                {ROLE_LABELS[profile.role]}
              </div>
            </div>
            <SignOutButton />
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-6xl flex-1">
        <aside className="hidden w-56 shrink-0 border-r md:block">
          <div className="sticky top-0">
            <AppNav
              role={profile.role}
              orientation="vertical"
              unreadCount={unreadCount}
            />
          </div>
        </aside>
        <div className="min-w-0 flex-1">
          <div className="border-b md:hidden">
            <AppNav
              role={profile.role}
              orientation="horizontal"
              unreadCount={unreadCount}
            />
          </div>
          <main className="px-4 py-8">{children}</main>
        </div>
      </div>
    </div>
  );
}
