"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Bell,
  BookOpen,
  Building2,
  ChevronLeft,
  ChevronRight,
  FileText,
  FolderKanban,
  Gavel,
  Handshake,
  HelpCircle,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Settings,
  User,
  UserCog,
  X,
  type LucideIcon,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { HelpTour } from "@/components/help/help-tour";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { ROLE_ROUTES, type Role } from "@/lib/roles";
import { cn } from "@/lib/utils";

// =============================================================================
// Dark, role-aware app sidebar (CLAUDE.md §9). Replaces the old top-bar + light
// nav. Keeps the same source of truth — ROLE_ROUTES gates which items show, and
// `live` marks routes that are actually built (others render muted/inert, no
// 404s). Collapsible on desktop; a slide-in drawer on mobile.
// =============================================================================

type NavItem = { route: string; label: string; icon: LucideIcon; live: boolean };

// Canonical order + labels from §9, now with icons.
const NAV: NavItem[] = [
  { route: "/dashboard", label: "Dashboard", icon: LayoutDashboard, live: true },
  { route: "/projects", label: "Projects", icon: FolderKanban, live: true },
  { route: "/boqs", label: "All BOQs", icon: FileText, live: true },
  { route: "/library", label: "BOQ Library", icon: BookOpen, live: true },
  { route: "/tasks", label: "My Tasks", icon: ListChecks, live: false },
  { route: "/tenders", label: "Tenders", icon: Gavel, live: true },
  { route: "/negotiations", label: "Negotiations", icon: Handshake, live: true },
  { route: "/activity", label: "Activity", icon: Activity, live: true },
  { route: "/users", label: "Users", icon: UserCog, live: true },
  { route: "/notifications", label: "Notifications", icon: Bell, live: true },
  { route: "/settings", label: "Settings", icon: Settings, live: true },
];

function isActive(pathname: string, route: string): boolean {
  if (route === "/dashboard") return pathname === "/dashboard";
  return pathname === route || pathname.startsWith(route + "/");
}

export function Sidebar({
  role,
  roleLabel,
  fullName,
  userId,
  unreadCount = 0,
  logoUrl = null,
}: {
  role: Role;
  roleLabel: string;
  fullName: string;
  userId?: string;
  unreadCount?: number;
  logoUrl?: string | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  // Live unread-notification badge. Seeded from the server-rendered count, then
  // kept current by a realtime subscription on this user's `notifications` rows.
  // The same `count`/`pulse` state drives every place the badge renders — the
  // desktop rail (number + collapsed dot) and the mobile drawer — so a new
  // arrival pings the whole sidebar at once.
  const [count, setCount] = useState(unreadCount);
  const [pulse, setPulse] = useState(false);
  const prevCount = useRef(unreadCount);

  // Re-seed if the server prop changes (e.g. a navigation re-renders the shell).
  useEffect(() => {
    setCount(unreadCount);
    prevCount.current = unreadCount;
  }, [unreadCount]);

  useEffect(() => {
    if (!userId) return;
    const supabase = createClient();

    // Refetch the exact unread count (RLS-scoped) on any change, so reads,
    // bulk "mark all read", and deletes all stay accurate — not just inserts.
    async function refresh() {
      const { count: c } = await supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("is_read", false);
      const next = c ?? 0;
      setCount(next);
      if (next > prevCount.current) {
        setPulse(true);
        window.setTimeout(() => setPulse(false), 2500);
      }
      prevCount.current = next;
    }

    const channel = supabase
      .channel(`notif-badge-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${userId}`,
        },
        () => {
          void refresh();
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId]);

  const allowed = new Set(ROLE_ROUTES[role]);
  const items = NAV.filter((i) => allowed.has(i.route));
  const initial = fullName.trim().charAt(0).toUpperCase() || "?";

  async function handleSignOut() {
    setSigningOut(true);
    const supabase = createClient();
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  // ---- shared inner content (used by both desktop rail and mobile drawer) ----
  function Brand({ showText }: { showText: boolean }) {
    return (
      <Link
        href="/dashboard"
        onClick={() => setMobileOpen(false)}
        className="flex items-center gap-3 px-4 py-5"
      >
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={logoUrl}
            alt="Organization logo"
            className="h-9 w-9 shrink-0 rounded-lg bg-white object-contain"
          />
        ) : (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Building2 className="h-5 w-5" />
          </span>
        )}
        {showText && (
          <span className="min-w-0">
            <span className="block truncate text-sm font-bold tracking-tight leading-tight text-white">
              BOQ Suite
            </span>
            <span className="block truncate text-xs leading-tight text-slate-400">
              Estimate. Tender. Award.
            </span>
          </span>
        )}
      </Link>
    );
  }

  function NavLinks({ showText }: { showText: boolean }) {
    return (
      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 py-2">
        {items.map((item) => {
          const Icon = item.icon;
          const base =
            "group flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors";
          if (!item.live) {
            return (
              <span
                key={item.route}
                title={showText ? "Coming soon" : `${item.label} (coming soon)`}
                className={cn(
                  base,
                  "cursor-default text-slate-500",
                  !showText && "justify-center",
                )}
              >
                <Icon className="h-[18px] w-[18px] shrink-0" />
                {showText && <span className="truncate">{item.label}</span>}
              </span>
            );
          }
          const active = isActive(pathname, item.route);
          const showBadge = item.route === "/notifications" && count > 0;
          return (
            <Link
              key={item.route}
              href={item.route}
              data-tour={item.route}
              onClick={() => setMobileOpen(false)}
              aria-current={active ? "page" : undefined}
              title={!showText ? item.label : undefined}
              className={cn(
                base,
                !showText && "justify-center",
                active
                  ? "bg-primary/15 font-semibold text-white"
                  : "text-slate-200 hover:bg-white/5 hover:text-white",
              )}
            >
              <span className="relative">
                <Icon
                  className={cn(
                    "h-[18px] w-[18px] shrink-0",
                    active ? "text-primary" : "",
                  )}
                />
                {showBadge && !showText && (
                  <span className="absolute -right-1 -top-1 flex h-2 w-2">
                    {pulse && (
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-600 opacity-75" />
                    )}
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-red-600" />
                  </span>
                )}
              </span>
              {showText && <span className="flex-1 truncate">{item.label}</span>}
              {showBadge && showText && (
                <span
                  className={cn(
                    "inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1.5 text-xs font-semibold text-white",
                    pulse && "animate-pulse ring-2 ring-red-500/40",
                  )}
                >
                  {count > 99 ? "99+" : count}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
    );
  }

  function UserFooter({ showText }: { showText: boolean }) {
    return (
      <div className="border-t border-white/10 p-3">
        <div
          title={!showText ? `${fullName} · ${roleLabel}` : undefined}
          className={cn(
            "flex items-center gap-3 rounded-lg px-2 py-2",
            showText && "bg-white/5",
            !showText && "justify-center px-0",
          )}
        >
          <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-primary/60 text-sm font-semibold text-primary-foreground ring-2 ring-white/10">
            {initial}
            <span
              className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-neutral-900 bg-emerald-500"
              aria-hidden
            />
          </span>
          {showText && (
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium leading-tight text-white">
                {fullName}
              </span>
              <span className="block truncate text-xs leading-tight text-slate-400">
                {roleLabel}
              </span>
            </span>
          )}
        </div>
        <Link
          href="/profile"
          onClick={() => setMobileOpen(false)}
          title={!showText ? "My profile" : undefined}
          className={cn(
            "mt-1 flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm text-slate-300 transition-colors hover:bg-white/5 hover:text-white",
            !showText && "justify-center",
          )}
        >
          <User className="h-[18px] w-[18px] shrink-0" />
          {showText && <span>My profile</span>}
        </Link>
        <button
          type="button"
          onClick={() => {
            setMobileOpen(false);
            setHelpOpen(true);
          }}
          title={!showText ? "Help & tour" : undefined}
          className={cn(
            "mt-1 flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm text-slate-300 transition-colors hover:bg-white/5 hover:text-white",
            !showText && "justify-center",
          )}
        >
          <HelpCircle className="h-[18px] w-[18px] shrink-0" />
          {showText && <span>Help &amp; tour</span>}
        </button>
        <button
          type="button"
          onClick={handleSignOut}
          disabled={signingOut}
          title={!showText ? "Logout" : undefined}
          className={cn(
            "mt-1 flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm text-slate-300 transition-colors hover:bg-white/5 hover:text-white disabled:opacity-50",
            !showText && "justify-center",
          )}
        >
          <LogOut className="h-[18px] w-[18px] shrink-0" />
          {showText && <span>{signingOut ? "Signing out…" : "Logout"}</span>}
        </button>
      </div>
    );
  }

  return (
    <>
      {/* ---- Desktop rail (in flow) ---- */}
      <aside
        className={cn(
          "sticky top-0 hidden h-screen shrink-0 flex-col bg-neutral-900 text-slate-200 transition-[width] duration-200 md:flex",
          collapsed ? "w-16" : "w-60",
        )}
      >
        <div className="relative flex items-center">
          <Brand showText={!collapsed} />
          {/* Collapse control — only when expanded, pinned to the right so it
              never sits over the brand. The expand control lives below (collapsed). */}
          {!collapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              aria-label="Collapse sidebar"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          )}
        </div>
        {/* Collapsed: a distinct, full-width expand button (no overlap with the logo). */}
        {collapsed && (
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            aria-label="Expand sidebar"
            title="Expand sidebar"
            className="mx-auto mb-1 flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        )}
        <NavLinks showText={!collapsed} />
      </aside>

      {/* ---- Mobile top bar ---- */}
      <div className="fixed inset-x-0 top-0 z-30 flex h-14 items-center gap-3 border-b border-white/10 bg-neutral-900 px-4 text-white md:hidden">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Open menu"
          className="rounded-md p-1.5 hover:bg-white/10"
        >
          <Menu className="h-5 w-5" />
        </button>
        <Link href="/dashboard" className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Building2 className="h-4 w-4" />
          </span>
          <span className="text-sm font-semibold">BOQ Suite</span>
        </Link>
        <div className="ml-auto">
          <ThemeToggle variant="dark" />
        </div>
      </div>

      {/* ---- Mobile drawer ---- */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="absolute left-0 top-0 flex h-full w-64 flex-col bg-neutral-900 text-slate-200 shadow-xl">
            <div className="flex items-center justify-between pr-2">
              <Brand showText />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close menu"
                className="rounded-md p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <NavLinks showText />
            <UserFooter showText />
          </aside>
        </div>
      )}

      {/* Help dialog + guided tour overlay (rendered once, portals to body). */}
      <HelpTour role={role} open={helpOpen} onOpenChange={setHelpOpen} />
    </>
  );
}
