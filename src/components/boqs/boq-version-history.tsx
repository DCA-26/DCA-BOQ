"use client";

import { useState } from "react";
import { formatDate, formatINR } from "@/lib/format";
import { BOQ_STATUS_LABELS, type BoqStatus } from "@/lib/validations/boq";
import type { BoqVersionSnapshot } from "@/types/database";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Dialog, DialogHeader } from "@/components/ui/dialog";

// =============================================================================
// Version history viewer (Step 16). Read-only. Internal staff see every frozen
// boq_versions snapshot (written by the trigger on entry into pending_sr_review /
// client_approved). Previous versions are immutable; this just renders the JSONB.
// =============================================================================

export type VersionView = {
  versionNumber: number;
  statusAtSnapshot: string;
  createdAt: string;
  triggeredByName: string | null;
  note: string | null;
  snapshot: BoqVersionSnapshot;
};

function statusLabel(s: string): string {
  return (BOQ_STATUS_LABELS as Record<string, string>)[s] ?? s;
}

function num(v: unknown): number {
  return typeof v === "number" && !Number.isNaN(v) ? v : 0;
}

export function BoqVersionHistory({ versions }: { versions: VersionView[] }) {
  const [open, setOpen] = useState<VersionView | null>(null);

  return (
    <Card>
      <CardHeader className="p-4">
        <CardTitle className="text-base">Version history</CardTitle>
        <CardDescription>
          Frozen snapshots taken when this BOQ was submitted for review or
          approved by the client. Read-only.
        </CardDescription>
      </CardHeader>
      <CardContent className="p-4 pt-0">
        <ul className="divide-y">
          {versions.map((v) => (
            <li
              key={v.versionNumber}
              className="flex flex-wrap items-center justify-between gap-2 py-2.5"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-medium">v{v.versionNumber}</span>
                  <Badge
                    variant={
                      v.statusAtSnapshot === "client_approved"
                        ? "success"
                        : "secondary"
                    }
                  >
                    {statusLabel(v.statusAtSnapshot)}
                  </Badge>
                </div>
                <div className="truncate text-xs text-muted-foreground">
                  {formatDate(v.createdAt)}
                  {v.triggeredByName ? ` · ${v.triggeredByName}` : ""}
                </div>
                {v.note && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Note: {v.note}
                  </p>
                )}
              </div>
              <Button variant="outline" size="sm" onClick={() => setOpen(v)}>
                View
              </Button>
            </li>
          ))}
        </ul>
      </CardContent>

      <Dialog
        open={open != null}
        onOpenChange={(o) => !o && setOpen(null)}
        className="max-w-lg"
      >
        {open && <VersionDetail version={open} />}
      </Dialog>
    </Card>
  );
}

function VersionDetail({ version }: { version: VersionView }) {
  const { snapshot } = version;
  const sections = snapshot.sections ?? [];

  return (
    <div>
      <DialogHeader
        title={`Version ${version.versionNumber} — ${statusLabel(
          version.statusAtSnapshot,
        )}`}
        description={`Snapshot from ${formatDate(version.createdAt)}.`}
      />

      <div className="max-h-[60vh] space-y-4 overflow-y-auto">
        {sections.length === 0 ? (
          <p className="py-4 text-sm text-muted-foreground">
            This snapshot has no sections.
          </p>
        ) : (
          sections.map((s, si) => (
            <div key={si} className="rounded-md border">
              <div className="flex items-center justify-between gap-2 border-b bg-muted/40 px-3 py-2">
                <span className="text-sm font-semibold">
                  {s.section?.section_name ?? "Section"}
                </span>
                <span className="text-sm font-medium">
                  {formatINR(num(s.section?.section_total))}
                </span>
              </div>
              <ul className="divide-y">
                {(s.items ?? []).map((it, ii) => (
                  <li
                    key={ii}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
                  >
                    <div className="min-w-0">
                      <div className="truncate">{it.item_name ?? "Item"}</div>
                      <div className="text-xs text-muted-foreground">
                        {num(it.quantity)} {it.unit ?? ""} ×{" "}
                        {formatINR(num(it.architect_rate), true)}
                      </div>
                    </div>
                    <span className="shrink-0 font-medium">
                      {formatINR(num(it.total_with_gst))}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </div>

      <div className="mt-4 flex items-center justify-between border-t pt-3 text-sm">
        <span className="text-muted-foreground">Grand total</span>
        <span className="text-base font-bold">
          {formatINR(num(snapshot.boq?.grand_total))}
        </span>
      </div>
    </div>
  );
}
