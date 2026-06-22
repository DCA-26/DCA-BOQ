"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatDate } from "@/lib/format";
import type { Notification } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  markNotificationReadAction,
  markAllNotificationsReadAction,
} from "@/app/(app)/notifications/actions";

// =============================================================================
// Notifications list (Step 16). Renders the user's notifications with read/unread
// styling, a deep link to the referenced BOQ/tender, per-item "Mark read", and a
// "Mark all read" control. All writes go through the RLS-scoped server actions.
// =============================================================================

// Map a notification's reference to its in-app destination.
function hrefFor(n: Notification): string | null {
  if (!n.reference_id) return null;
  if (n.reference_type === "boq") return `/boqs/${n.reference_id}`;
  if (n.reference_type === "tender") return `/tenders/${n.reference_id}`;
  if (n.reference_type === "project") return `/projects/${n.reference_id}`;
  return null;
}

export function NotificationsList({ items }: { items: Notification[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const unread = items.filter((n) => !n.is_read).length;

  async function markOne(id: string) {
    setError(null);
    setBusy(true);
    const res = await markNotificationReadAction({ id });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    router.refresh();
  }

  async function markAll() {
    setError(null);
    setBusy(true);
    const res = await markAllNotificationsReadAction();
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {unread > 0 ? `${unread} unread` : "You're all caught up."}
        </p>
        {unread > 0 && (
          <Button variant="outline" size="sm" onClick={markAll} disabled={busy}>
            Mark all read
          </Button>
        )}
      </div>

      {items.length === 0 ? (
        <p className="rounded-md border py-10 text-center text-sm text-muted-foreground">
          No notifications yet.
        </p>
      ) : (
        <ul className="divide-y rounded-md border">
          {items.map((n) => {
            const href = hrefFor(n);
            const body = (
              <div className="flex items-start gap-3 p-4">
                <span
                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                    n.is_read ? "bg-transparent" : "bg-primary"
                  }`}
                  aria-hidden
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-sm ${n.is_read ? "font-medium" : "font-semibold"}`}
                    >
                      {n.title}
                    </span>
                    {!n.is_read && <Badge variant="default">New</Badge>}
                  </div>
                  {n.message && (
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {n.message}
                    </p>
                  )}
                  <p className="mt-1 text-xs text-muted-foreground">
                    {formatDate(n.created_at)}
                  </p>
                </div>
              </div>
            );

            return (
              <li
                key={n.id}
                className={n.is_read ? "" : "bg-accent/30"}
              >
                <div className="flex items-center justify-between gap-2">
                  {href ? (
                    <Link
                      href={href}
                      className="min-w-0 flex-1 transition-colors hover:bg-accent/40"
                      onClick={() => {
                        if (!n.is_read) void markNotificationReadAction({ id: n.id });
                      }}
                    >
                      {body}
                    </Link>
                  ) : (
                    <div className="min-w-0 flex-1">{body}</div>
                  )}
                  {!n.is_read && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="mr-3 shrink-0"
                      onClick={() => markOne(n.id)}
                      disabled={busy}
                    >
                      Mark read
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
