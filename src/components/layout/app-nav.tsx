"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ROLE_ROUTES, type Role } from "@/lib/roles";

// =============================================================================
// Role-aware navigation (CLAUDE.md §9 sidebar). Driven by ROLE_ROUTES so it
// stays in lock-step with the route guards — a role only ever sees items it can
// actually reach. Routes not yet built render as muted, inert labels (no 404s);
// they light up as their step ships.
// =============================================================================

type NavItem = { route: string; label: string; live: boolean };

// Canonical order + labels from §9. `live` = the route is built.
const NAV: NavItem[] = [
  { route: "/dashboard", label: "Dashboard", live: true },
  { route: "/projects", label: "Projects", live: true },
  { route: "/boqs", label: "All BOQs", live: true },
  { route: "/library", label: "BOQ Library", live: true },
  { route: "/tasks", label: "My Tasks", live: false },
  { route: "/tenders", label: "Tenders", live: true },
  { route: "/aggregator", label: "BOQ Aggregator", live: true },
  { route: "/team", label: "Team", live: false },
  { route: "/activity", label: "Activity", live: false },
  { route: "/users", label: "Users", live: true },
  { route: "/notifications", label: "Notifications", live: true },
  { route: "/settings", label: "Settings", live: false },
];

function isActive(pathname: string, route: string): boolean {
  if (route === "/dashboard") return pathname === "/dashboard";
  return pathname === route || pathname.startsWith(route + "/");
}

export function AppNav({
  role,
  orientation = "vertical",
  unreadCount = 0,
}: {
  role: Role;
  orientation?: "vertical" | "horizontal";
  unreadCount?: number;
}) {
  const pathname = usePathname();
  const allowed = new Set(ROLE_ROUTES[role]);
  const items = NAV.filter((i) => allowed.has(i.route));

  return (
    <nav
      className={
        orientation === "vertical"
          ? "flex flex-col gap-1 p-3"
          : "flex gap-1 overflow-x-auto p-2"
      }
    >
      {items.map((item) => {
        const base =
          "whitespace-nowrap rounded-md px-3 py-2 text-sm transition-colors";
        if (!item.live) {
          return (
            <span
              key={item.route}
              className={`${base} cursor-default text-muted-foreground/50`}
              title="Coming soon"
            >
              {item.label}
            </span>
          );
        }
        const active = isActive(pathname, item.route);
        const showBadge = item.route === "/notifications" && unreadCount > 0;
        return (
          <Link
            key={item.route}
            href={item.route}
            aria-current={active ? "page" : undefined}
            className={`${base} flex items-center justify-between gap-2 ${
              active
                ? "bg-accent font-medium text-accent-foreground"
                : "text-foreground/80 hover:bg-accent/50 hover:text-accent-foreground"
            }`}
          >
            <span>{item.label}</span>
            {showBadge && (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
