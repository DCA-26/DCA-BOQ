"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { formatDate, formatINR } from "@/lib/format";
import { type BoqStatus } from "@/lib/validations/boq";
import type { BoqItem } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Dialog, DialogHeader, DialogFooter } from "@/components/ui/dialog";
import {
  approveBoqAction,
  requestRevisionAction,
} from "@/app/(app)/boqs/client-actions";

type ClientSection = {
  id: string;
  section_name: string;
  section_type: string;
  section_total: number;
  display_order: number;
};

type ClientBoq = {
  id: string;
  boq_number: string | null;
  title: string;
  description: string | null;
  status: BoqStatus;
  client_name: string | null;
  dispatch_date: string | null;
  validity_days: number | null;
  subtotal: number;
  total_gst: number;
  grand_total: number;
  terms_conditions: string | null;
  client_revision_note: string | null;
};

// The clean, no-internal-chrome client portal for a single dispatched BOQ
// (CLAUDE.md §9). The client can see full pricing (only contractors are blind),
// and — while the BOQ is awaiting them — approve it or request a revision with
// optional per-item remarks. Both transitions are re-checked server-side.
export function ClientBoqView({
  boq,
  projectName,
  sections,
  items,
  existingRemarks,
}: {
  boq: ClientBoq;
  projectName: string | null;
  sections: ClientSection[];
  items: BoqItem[];
  existingRemarks: Record<string, string>;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"view" | "revise">("view");
  const [remarks, setRemarks] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [approveOpen, setApproveOpen] = useState(false);

  const awaitingClient = boq.status === "client_review";

  // Items grouped under their section, both in display order.
  const grouped = useMemo(() => {
    const bySection = new Map<string, BoqItem[]>();
    for (const it of items) {
      const list = bySection.get(it.section_id) ?? [];
      list.push(it);
      bySection.set(it.section_id, list);
    }
    return [...sections]
      .sort((a, b) => a.display_order - b.display_order)
      .map((s) => ({
        section: s,
        items: (bySection.get(s.id) ?? []).sort(
          (a, b) => a.display_order - b.display_order,
        ),
      }));
  }, [sections, items]);

  async function approve() {
    setError(null);
    setBusy(true);
    const res = await approveBoqAction({ boq_id: boq.id });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setApproveOpen(false);
    router.refresh();
  }

  async function submitRevision() {
    setError(null);
    setBusy(true);
    const item_remarks = Object.entries(remarks)
      .map(([boq_item_id, remark]) => ({ boq_item_id, remark: remark.trim() }))
      .filter((r) => r.remark.length > 0);
    const res = await requestRevisionAction({
      boq_id: boq.id,
      note,
      item_remarks,
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    router.refresh();
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold tracking-tight">{boq.title}</h1>
          <StatusPill status={boq.status} />
        </div>
        <p className="text-sm text-muted-foreground">
          <span className="font-mono">{boq.boq_number ?? "—"}</span>
          {projectName ? ` · ${projectName}` : ""}
        </p>
        {boq.description && (
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            {boq.description}
          </p>
        )}
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* Status banners */}
      {boq.status === "client_approved" && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <div className="font-medium">You approved this BOQ. Thank you.</div>
          <p className="mt-1">
            It is now approved and locked. No further action is needed from you.
          </p>
        </div>
      )}

      {boq.status === "client_revision" && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <div className="font-medium">You requested changes.</div>
          <p className="mt-1">
            The team is revising this BOQ and will share an updated version with
            you. No further action is needed for now.
          </p>
          {boq.client_revision_note && (
            <p className="mt-2 whitespace-pre-wrap">
              <span className="font-medium">Your note:</span>{" "}
              {boq.client_revision_note}
            </p>
          )}
        </div>
      )}

      {awaitingClient && mode === "view" && (
        <div className="rounded-md border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
          Shared with you
          {boq.dispatch_date ? ` on ${formatDate(boq.dispatch_date)}` : ""}
          {boq.validity_days
            ? ` · valid for ${boq.validity_days} day(s)`
            : ""}
          . Please review the items below, then approve or request changes.
        </div>
      )}

      {mode === "revise" && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Add a remark against any item you want changed (optional), then write a
          short summary at the bottom and submit.
        </div>
      )}

      {/* Sections + items */}
      <div className="space-y-5">
        {grouped.map(({ section, items: secItems }) => (
          <Card key={section.id}>
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <CardTitle className="text-base">
                    {section.section_name}
                  </CardTitle>
                  <CardDescription>{section.section_type}</CardDescription>
                </div>
                <div className="text-right">
                  <div className="text-xs text-muted-foreground">
                    Section total
                  </div>
                  <div className="font-medium">
                    {formatINR(section.section_total)}
                  </div>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {secItems.length === 0 ? (
                <p className="text-sm text-muted-foreground">No items.</p>
              ) : (
                secItems.map((it) => (
                  <ItemRow
                    key={it.id}
                    item={it}
                    revise={mode === "revise"}
                    remark={remarks[it.id] ?? ""}
                    onRemarkChange={(v) =>
                      setRemarks((prev) => ({ ...prev, [it.id]: v }))
                    }
                    existingRemark={existingRemarks[it.id]}
                    busy={busy}
                  />
                ))
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Totals */}
      <Card>
        <CardContent className="space-y-2 py-5">
          <Row label="Subtotal" value={formatINR(boq.subtotal)} />
          <Row label="GST" value={formatINR(boq.total_gst)} />
          <div className="flex items-center justify-between border-t pt-2">
            <span className="font-semibold">Grand total</span>
            <span className="text-lg font-bold">
              {formatINR(boq.grand_total)}
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Terms */}
      {boq.terms_conditions && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Terms &amp; conditions</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="whitespace-pre-wrap text-sm text-muted-foreground">
              {boq.terms_conditions}
            </p>
          </CardContent>
        </Card>
      )}

      {/* Actions */}
      {awaitingClient && mode === "view" && (
        <div className="sticky bottom-0 -mx-4 flex flex-wrap justify-end gap-2 border-t bg-background/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-md sm:border">
          <Button
            variant="outline"
            onClick={() => {
              setError(null);
              setMode("revise");
            }}
            disabled={busy}
          >
            Request changes
          </Button>
          <Button onClick={() => setApproveOpen(true)} disabled={busy}>
            Approve BOQ
          </Button>
        </div>
      )}

      {awaitingClient && mode === "revise" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Request a revision</CardTitle>
            <CardDescription>
              Summarise what you&apos;d like changed. Per-item remarks above are
              included automatically.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="rev_note">Summary</Label>
              <Textarea
                id="rev_note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Please revise the flooring rates and remove the false ceiling line item."
                disabled={busy}
                rows={4}
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setMode("view");
                  setError(null);
                }}
                disabled={busy}
              >
                Cancel
              </Button>
              <Button
                onClick={submitRevision}
                disabled={busy || note.trim().length < 5}
              >
                {busy ? "Sending…" : "Submit revision request"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Approve confirmation */}
      <Dialog open={approveOpen} onOpenChange={setApproveOpen}>
        <DialogHeader
          title="Approve this BOQ?"
          description="Once approved, the BOQ is locked. This can't be undone."
        />
        <p className="text-sm text-muted-foreground">
          Grand total:{" "}
          <span className="font-medium text-foreground">
            {formatINR(boq.grand_total)}
          </span>
        </p>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => setApproveOpen(false)}
            disabled={busy}
          >
            Cancel
          </Button>
          <Button onClick={approve} disabled={busy}>
            {busy ? "Approving…" : "Yes, approve"}
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}

function StatusPill({ status }: { status: BoqStatus }) {
  const map: Record<BoqStatus, { label: string; cls: string }> = {
    draft: { label: "Draft", cls: "bg-muted text-muted-foreground" },
    pending_sr_review: {
      label: "In review",
      cls: "bg-muted text-muted-foreground",
    },
    revision_required: {
      label: "In review",
      cls: "bg-muted text-muted-foreground",
    },
    sr_approved: {
      label: "In review",
      cls: "bg-muted text-muted-foreground",
    },
    client_review: {
      label: "Awaiting your review",
      cls: "bg-blue-100 text-blue-800",
    },
    client_revision: {
      label: "Changes requested",
      cls: "bg-amber-100 text-amber-900",
    },
    client_approved: {
      label: "Approved",
      cls: "bg-emerald-100 text-emerald-900",
    },
  };
  const { label, cls } = map[status];
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${cls}`}
    >
      {label}
    </span>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span>{value}</span>
    </div>
  );
}

function ItemRow({
  item,
  revise,
  remark,
  onRemarkChange,
  existingRemark,
  busy,
}: {
  item: BoqItem;
  revise: boolean;
  remark: string;
  onRemarkChange: (v: string) => void;
  existingRemark?: string;
  busy: boolean;
}) {
  const isArea = item.length != null && item.width != null;
  return (
    <div className="rounded-md border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-medium">{item.item_name}</div>
          {item.short_description && (
            <div className="text-xs text-muted-foreground">
              {item.short_description}
            </div>
          )}
        </div>
        <div className="text-right font-medium">
          {formatINR(item.total_with_gst)}
        </div>
      </div>

      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted-foreground sm:grid-cols-4">
        <Cell label={isArea ? "Area" : "Qty"}>
          {isArea
            ? `${item.length} × ${item.width} ${item.unit}`
            : `${item.quantity} ${item.unit}`}
        </Cell>
        <Cell label="Rate">{formatINR(item.architect_rate, true)}</Cell>
        <Cell label={`GST (${item.gst_percent}%)`}>
          {formatINR(item.gst_amount)}
        </Cell>
        <Cell label="Amount">{formatINR(item.amount)}</Cell>
      </dl>

      {/* Existing remark the client already submitted (read-only). */}
      {!revise && existingRemark && (
        <div className="mt-2 rounded-md bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
          <span className="font-medium">Your remark:</span> {existingRemark}
        </div>
      )}

      {/* Revision mode: per-item remark input. */}
      {revise && (
        <div className="mt-2">
          <Textarea
            value={remark}
            onChange={(e) => onRemarkChange(e.target.value)}
            placeholder="Remark for this item (optional)"
            rows={2}
            disabled={busy}
            className="text-sm"
          />
        </div>
      )}
    </div>
  );
}

function Cell({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <dt className="text-[11px] uppercase tracking-wide text-muted-foreground/70">
        {label}
      </dt>
      <dd className="text-foreground">{children}</dd>
    </div>
  );
}
