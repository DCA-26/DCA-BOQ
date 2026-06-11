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

type BadgeVariant = "default" | "secondary" | "success" | "muted" | "destructive";

const BOQ_STATUS_VARIANT: Record<BoqStatus, BadgeVariant> = {
  draft: "muted",
  pending_sr_review: "secondary",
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
            <Link key={b.id} href={`/boqs/${b.id}`} className="group">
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
                </tr>
              </thead>
              <tbody>
                {boqs.map((b) => (
                  <tr
                    key={b.id}
                    onClick={() => router.push(`/boqs/${b.id}`)}
                    className="cursor-pointer border-b last:border-0 transition-colors hover:bg-muted/40"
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
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
