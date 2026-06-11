"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

// Friendly labels for known route segments. Anything not listed (typically a
// record id under a [id] dynamic segment) falls back to "Details".
const SEGMENT_LABELS: Record<string, string> = {
  dashboard: "Dashboard",
  projects: "Projects",
  boqs: "BOQs",
  library: "Library",
  tenders: "Tenders",
  aggregator: "Aggregator",
  team: "Team",
  activity: "Activity",
  users: "Users",
  notifications: "Notifications",
  settings: "Settings",
  matrix: "Comparison Matrix",
  tasks: "Tasks",
};

function labelFor(segment: string): string {
  return SEGMENT_LABELS[segment] ?? "Details";
}

type Crumb = { label: string; href: string };

// Auto breadcrumbs derived from the URL. Rendered once in the AppShell so every
// authenticated page gets a trail without per-page wiring. "Dashboard" is the
// implicit root; the final segment is the current page (not a link).
export function Breadcrumbs() {
  const pathname = usePathname();
  const segments = pathname.split("/").filter(Boolean);

  // On the dashboard itself there is nothing above it — show just the label.
  if (segments.length === 0 || (segments.length === 1 && segments[0] === "dashboard")) {
    return (
      <nav aria-label="Breadcrumb" className="mb-4">
        <span className="text-sm font-medium text-foreground">Dashboard</span>
      </nav>
    );
  }

  const crumbs: Crumb[] = [{ label: "Dashboard", href: "/dashboard" }];
  let href = "";
  for (const segment of segments) {
    href += `/${segment}`;
    crumbs.push({ label: labelFor(segment), href });
  }

  return (
    <nav aria-label="Breadcrumb" className="mb-4">
      <ol className="flex flex-wrap items-center gap-1.5 text-sm">
        {crumbs.map((crumb, i) => {
          const isLast = i === crumbs.length - 1;
          return (
            <li key={crumb.href} className="flex items-center gap-1.5">
              {i > 0 && (
                <ChevronRight
                  className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60"
                  aria-hidden
                />
              )}
              {isLast ? (
                <span
                  aria-current="page"
                  className="font-medium text-foreground"
                >
                  {crumb.label}
                </span>
              ) : (
                <Link
                  href={crumb.href}
                  className={cn(
                    "text-muted-foreground transition-colors hover:text-foreground",
                  )}
                >
                  {crumb.label}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
