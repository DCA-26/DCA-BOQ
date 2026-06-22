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

      {/* Sections + items — Excel-style tables */}
      <div className="space-y-6">
        {grouped.map(({ section, items: secItems }) => (
          <SectionTable
            key={section.id}
            section={section}
            items={secItems}
            revise={mode === "revise"}
            remarks={remarks}
            onRemarkChange={(id, v) =>
              setRemarks((prev) => ({ ...prev, [id]: v }))
            }
            existingRemarks={existingRemarks}
            busy={busy}
          />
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

// One section rendered as an Excel-like table: bordered header row, one line per
// item, and a footer carrying the section total. In revise mode a trailing
// "Remark" column appears with a per-item input so the client can mark exactly
// which lines need changing.
function SectionTable({
  section,
  items,
  revise,
  remarks,
  onRemarkChange,
  existingRemarks,
  busy,
}: {
  section: ClientSection;
  items: BoqItem[];
  revise: boolean;
  remarks: Record<string, string>;
  onRemarkChange: (id: string, v: string) => void;
  existingRemarks: Record<string, string>;
  busy: boolean;
}) {
  // #, Item, Unit, Qty, Rate, Amount, GST, Total = 8 columns before the total.
  const colsBeforeTotal = 7;
  const totalCols = revise ? 9 : 8;

  return (
    <div className="overflow-hidden rounded-lg border">
      {/* Section header bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-4 py-2.5">
        <div>
          <div className="font-semibold">{section.section_name}</div>
          <div className="text-xs text-muted-foreground">
            {section.section_type}
          </div>
        </div>
        <div className="text-right">
          <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
            Section total
          </div>
          <div className="font-semibold">
            {formatINR(section.section_total)}
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-sm">
          <thead>
            <tr className="border-b bg-muted/20 text-left text-[11px] uppercase tracking-wide text-muted-foreground [&>th]:border-r [&>th]:px-3 [&>th]:py-2 [&>th]:font-medium last:[&>th]:border-r-0">
              <th className="w-10 text-center">#</th>
              <th>Item</th>
              <th className="text-center">Unit</th>
              <th className="text-right">Qty</th>
              <th className="text-right">Rate</th>
              <th className="text-right">Amount</th>
              <th className="text-right">GST</th>
              <th className="text-right">Total</th>
              {revise && <th className="min-w-[200px]">Remark</th>}
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td
                  colSpan={totalCols}
                  className="px-3 py-4 text-center text-muted-foreground"
                >
                  No items.
                </td>
              </tr>
            ) : (
              items.map((it, idx) => {
                const isArea = it.length != null && it.width != null;
                return (
                  <tr
                    key={it.id}
                    className="border-b align-top last:border-b-0 [&>td]:border-r [&>td]:px-3 [&>td]:py-2 last:[&>td]:border-r-0"
                  >
                    <td className="text-center text-muted-foreground">
                      {idx + 1}
                    </td>
                    <td>
                      <div className="font-medium text-foreground">
                        {it.item_name}
                      </div>
                      {it.short_description && (
                        <div className="text-xs text-muted-foreground">
                          {it.short_description}
                        </div>
                      )}
                      {/* Remark the client already submitted (read-only). */}
                      {!revise && existingRemarks[it.id] && (
                        <div className="mt-1 rounded bg-amber-50 px-2 py-1 text-xs text-amber-900">
                          <span className="font-medium">Your remark:</span>{" "}
                          {existingRemarks[it.id]}
                        </div>
                      )}
                    </td>
                    <td className="text-center">{it.unit}</td>
                    <td className="text-right tabular-nums">
                      {isArea
                        ? `${it.length} × ${it.width}`
                        : it.quantity}
                    </td>
                    <td className="text-right tabular-nums">
                      {formatINR(it.architect_rate, true)}
                    </td>
                    <td className="text-right tabular-nums">
                      {formatINR(it.amount)}
                    </td>
                    <td className="whitespace-nowrap text-right tabular-nums">
                      {formatINR(it.gst_amount)}
                      <span className="ml-1 text-[10px] text-muted-foreground">
                        ({it.gst_percent}%)
                      </span>
                    </td>
                    <td className="text-right font-medium tabular-nums">
                      {formatINR(it.total_with_gst)}
                    </td>
                    {revise && (
                      <td>
                        <Textarea
                          value={remarks[it.id] ?? ""}
                          onChange={(e) => onRemarkChange(it.id, e.target.value)}
                          placeholder="Optional"
                          rows={2}
                          disabled={busy}
                          className="min-w-[180px] text-sm"
                        />
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
          <tfoot>
            <tr className="border-t bg-muted/20 font-medium [&>td]:px-3 [&>td]:py-2">
              <td colSpan={colsBeforeTotal} className="text-right">
                Section total
              </td>
              <td className="text-right tabular-nums">
                {formatINR(section.section_total)}
              </td>
              {revise && <td />}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
