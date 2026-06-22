"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, HelpCircle, LogOut, User, UserCog } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { HelpTour } from "@/components/help/help-tour";
import { NavSearch, type SearchItem } from "@/components/layout/nav-search";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { ROLE_ROUTES, type Role } from "@/lib/roles";
import { cn } from "@/lib/utils";

// Desktop top navbar (CLAUDE.md §11). Carries the global quick-search on the left
// and the signed-in identity + account actions — Help & tour, Logout, and
// (admins only) User Management — in a right-aligned profile dropdown, mirroring
// the sidebar footer so the same actions are reachable from the top of every
// page. Hidden on mobile, where the sidebar drawer already carries these.
// Account-management routes are gated by ROLE_ROUTES so the menu never offers a
// link the role can't open.
export function Topbar({
  role,
  roleLabel,
  fullName,
  searchItems,
}: {
  role: Role;
  roleLabel: string;
  fullName: string;
  searchItems: SearchItem[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const initial = fullName.trim().charAt(0).toUpperCase() || "?";
  const canManageUsers = ROLE_ROUTES[role].includes("/users");

  // Close the dropdown on an outside click or Escape.
  useEffect(() => {
    if (!open) return;
    function onClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function handleSignOut() {
    setSigningOut(true);
    const supabase = createClient();
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-20 hidden h-14 items-center justify-between gap-4 border-b bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/80 md:flex md:px-8">
      {searchItems.length > 0 ? (
        <NavSearch items={searchItems} />
      ) : (
        <span />
      )}

      <div className="flex shrink-0 items-center gap-1.5">
        <ThemeToggle />

        <div className="relative" ref={menuRef}>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-haspopup="menu"
          aria-expanded={open}
          className="flex items-center gap-2.5 rounded-md py-1.5 pl-1.5 pr-2 text-left transition-colors hover:bg-muted"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-neutral-800 text-sm font-semibold text-white">
            {initial}
          </span>
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-sm font-medium">{fullName}</span>
            <span className="block truncate text-xs text-muted-foreground">
              {roleLabel}
            </span>
          </span>
          <ChevronDown
            className={cn(
              "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
              open && "rotate-180",
            )}
          />
        </button>

        {open && (
          <div
            role="menu"
            className="absolute right-0 top-full z-30 mt-1.5 w-56 overflow-hidden rounded-lg border bg-popover p-1 shadow-lg"
          >
            <div className="px-2 py-2">
              <p className="truncate text-sm font-medium">{fullName}</p>
              <p className="truncate text-xs text-muted-foreground">{roleLabel}</p>
            </div>
            <div className="my-1 h-px bg-border" />

            <Link
              href="/profile"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-md px-2 py-2 text-sm transition-colors hover:bg-muted"
            >
              <User className="h-4 w-4 shrink-0 text-muted-foreground" />
              My profile
            </Link>

            {canManageUsers && (
              <Link
                href="/users"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2.5 rounded-md px-2 py-2 text-sm transition-colors hover:bg-muted"
              >
                <UserCog className="h-4 w-4 shrink-0 text-muted-foreground" />
                User Management
              </Link>
            )}

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                setHelpOpen(true);
              }}
              className="flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-sm transition-colors hover:bg-muted"
            >
              <HelpCircle className="h-4 w-4 shrink-0 text-muted-foreground" />
              Help &amp; tour
            </button>

            <div className="my-1 h-px bg-border" />

            <button
              type="button"
              role="menuitem"
              onClick={handleSignOut}
              disabled={signingOut}
              className="flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-sm text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-50"
            >
              <LogOut className="h-4 w-4 shrink-0" />
              {signingOut ? "Signing out…" : "Logout"}
            </button>
          </div>
        )}
        </div>
      </div>

      {/* Help dialog + guided tour overlay (portals to body). */}
      <HelpTour role={role} open={helpOpen} onOpenChange={setHelpOpen} />
    </header>
  );
}
