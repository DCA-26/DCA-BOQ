"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatDate, formatINR } from "@/lib/format";
import {
  BOQ_STATUS_LABELS,
  BOQ_TYPE_LABELS,
  type BoqStatus,
  type BoqType,
} from "@/lib/validations/boq";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogHeader, DialogFooter } from "@/components/ui/dialog";
import { deleteBoqAction } from "@/app/(app)/boqs/actions";

type BadgeVariant = "default" | "secondary" | "success" | "muted" | "destructive";

const BOQ_STATUS_VARIANT: Record<BoqStatus, BadgeVariant> = {
  draft: "muted",
  pending_sr_review: "destructive",
  revision_required: "destructive",
  sr_approved: "default",
  client_review: "default",
  client_revision: "destructive",
  client_approved: "success",
};

// Client-facing status labels (CLAUDE.md §9 clean portal).
const CLIENT_STATUS_LABELS: Partial<Record<BoqStatus, string>> = {
  client_review: "Awaiting your review",
  client_revision: "Changes requested",
  client_approved: "Approved",
};

export type BoqListRow = {
  id: string;
  boq_number: string | null;
  title: string;
  boq_type: BoqType;
  status: BoqStatus;
  grand_total: number;
  updated_at: string;
  project: { name: string; project_code: string | null } | null;
};

type ViewMode = "cards" | "table";
const STORAGE_KEY = "boq-list-view";

function statusBadge(b: BoqListRow, mode: "internal" | "client") {
  if (mode === "client") {
    return (
      <Badge
        variant={
          b.status === "client_approved"
            ? "success"
            : b.status === "client_revision"
              ? "secondary"
              : "default"
        }
      >
        {CLIENT_STATUS_LABELS[b.status] ?? BOQ_STATUS_LABELS[b.status]}
      </Badge>
    );
  }
  return (
    <Badge variant={BOQ_STATUS_VARIANT[b.status]}>
      {BOQ_STATUS_LABELS[b.status]}
    </Badge>
  );
}

// BOQ list with a cards/table view toggle. The viewer's choice is remembered in
// localStorage. `mode` controls status labels and which columns show — the client
// portal uses its own friendly labels and hides the internal BOQ-type column.
export function BoqList({
  boqs,
  mode,
}: {
  boqs: BoqListRow[];
  mode: "internal" | "client";
}) {
  const router = useRouter();
  const [view, setView] = useState<ViewMode>("cards");
  const [deleteTarget, setDeleteTarget] = useState<BoqListRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    const res = await deleteBoqAction({ id: deleteTarget.id });
    setDeleting(false);
    if (!res.ok) {
      setDeleteError(res.error);
      return;
    }
    setDeleteTarget(null);
    router.refresh();
  }

  // Restore the saved preference after mount (avoids SSR/client mismatch).
  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "cards" || saved === "table") setView(saved);
  }, []);

  function choose(next: ViewMode) {
    setView(next);
    window.localStorage.setItem(STORAGE_KEY, next);
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <div className="inline-flex rounded-md border p-0.5">
          <button
            type="button"
            onClick={() => choose("cards")}
            aria-pressed={view === "cards"}
            className={`rounded px-3 py-1 text-sm font-medium transition-colors ${
              view === "cards"
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Cards
          </button>
          <button
            type="button"
            onClick={() => choose("table")}
            aria-pressed={view === "table"}
            className={`rounded px-3 py-1 text-sm font-medium transition-colors ${
              view === "table"
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Table
          </button>
        </div>
      </div>

      {view === "cards" ? (
        <div
          className={
            mode === "client"
              ? "grid grid-cols-1 gap-4 sm:grid-cols-2"
              : "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
          }
        >
          {boqs.map((b) => (
            <div key={b.id} className="group relative">
              <Link href={`/boqs/${b.id}`}>
                <Card className="h-full transition-colors group-hover:border-foreground/30">
                  <CardHeader>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <CardTitle className="truncate text-base">
                          {b.title}
                        </CardTitle>
                        <CardDescription className="font-mono text-xs">
                          {b.boq_number ?? "—"}
                        </CardDescription>
                      </div>
                      {statusBadge(b, mode)}
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-1 text-sm text-muted-foreground">
                    <div className="truncate">
                      {b.project?.name ?? "—"}
                      {mode === "internal" && b.boq_type
                        ? ` · ${BOQ_TYPE_LABELS[b.boq_type]}`
                        : ""}
                    </div>
                    <div className="font-medium text-foreground">
                      {formatINR(b.grand_total)}
                    </div>
                    <div className="text-xs">Updated {formatDate(b.updated_at)}</div>
                  </CardContent>
                </Card>
              </Link>
              {mode === "internal" && b.status === "draft" && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="absolute right-2 top-2 z-10 h-7 w-7 p-0 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setDeleteTarget(b);
                    setDeleteError(null);
                  }}
                  title="Delete BOQ"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
                </Button>
              )}
            </div>
          ))}
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-2.5 font-medium">BOQ</th>
                  <th className="px-4 py-2.5 font-medium">Number</th>
                  <th className="px-4 py-2.5 font-medium">Project</th>
                  {mode === "internal" && (
                    <th className="px-4 py-2.5 font-medium">Type</th>
                  )}
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 text-right font-medium">Total</th>
                  <th className="px-4 py-2.5 font-medium">Updated</th>
                  {mode === "internal" && (
                    <th className="px-4 py-2.5 font-medium w-10"></th>
                  )}
                </tr>
              </thead>
              <tbody>
                {boqs.map((b) => (
                  <tr
                    key={b.id}
                    onClick={() => router.push(`/boqs/${b.id}`)}
                    className="group/row cursor-pointer border-b last:border-0 transition-colors hover:bg-muted/40"
                  >
                    <td className="px-4 py-3 font-medium text-foreground">
                      {b.title}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                      {b.boq_number ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {b.project?.name ?? "—"}
                    </td>
                    {mode === "internal" && (
                      <td className="px-4 py-3 text-muted-foreground">
                        {b.boq_type ? BOQ_TYPE_LABELS[b.boq_type] : "—"}
                      </td>
                    )}
                    <td className="px-4 py-3">{statusBadge(b, mode)}</td>
                    <td className="px-4 py-3 text-right font-medium text-foreground">
                      {formatINR(b.grand_total)}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {formatDate(b.updated_at)}
                    </td>
                    {mode === "internal" && (
                      <td className="px-4 py-3">
                        {b.status === "draft" && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 w-7 p-0 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover/row:opacity-100"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteTarget(b);
                              setDeleteError(null);
                            }}
                            title="Delete BOQ"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
                          </Button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Dialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
      >
        <DialogHeader
          title="Delete BOQ"
          description={`Are you sure you want to delete "${deleteTarget?.title}"? This action cannot be undone.`}
        />
        {deleteError && (
          <p className="text-sm text-destructive">{deleteError}</p>
        )}
        <DialogFooter>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setDeleteTarget(null);
              setDeleteError(null);
            }}
            disabled={deleting}
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            size="sm"
            onClick={handleDelete}
            disabled={deleting}
          >
            {deleting ? "Deleting…" : "Delete"}
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}
