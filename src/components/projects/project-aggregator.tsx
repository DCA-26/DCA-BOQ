"use client";

import { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  Layers,
  Printer,
} from "lucide-react";
import { formatINR } from "@/lib/format";
import { BOQ_STATUS_LABELS, type BoqStatus } from "@/lib/validations/boq";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

// =============================================================================
// Project-level BOQ Aggregator (CLAUDE.md §9). Lives inside the project detail
// page as a tab — combines this project's BOQs into a single rolled-up estimate
// with every line item visible and Excel/PDF export of the live selection.
//
// Ephemeral by design: the selection is held in component state and exported on
// demand (no saved `boq_aggregations` row). All money values are DB-maintained
// generated columns served through RLS — this view never recomputes them, it
// only sums BOQ totals for display.
// =============================================================================

type BadgeVariant = "default" | "secondary" | "success" | "muted" | "destructive";
const STATUS_VARIANT: Record<BoqStatus, BadgeVariant> = {
  draft: "muted",
  pending_sr_review: "destructive",
  revision_required: "destructive",
  sr_approved: "default",
  client_review: "default",
  client_revision: "destructive",
  client_approved: "success",
};

export type AggItem = {
  id: string;
  item_code: string | null;
  item_name: string;
  unit: string;
  quantity: number;
  architect_rate: number;
  gst_percent: number;
  length: number | null;
  width: number | null;
  amount: number;
  gst_amount: number;
  total_with_gst: number;
};

export type AggSection = {
  id: string;
  section_name: string;
  section_type: string;
  section_total: number;
  items: AggItem[];
};

export type AggBoqFull = {
  id: string;
  boq_number: string | null;
  title: string;
  status: BoqStatus;
  subtotal: number;
  total_gst: number;
  grand_total: number;
  sections: AggSection[];
};

function qtyOrArea(it: AggItem): string {
  if (it.length != null && it.width != null) {
    return `${it.length} × ${it.width} ${it.unit}`;
  }
  return `${it.quantity} ${it.unit}`;
}

export function ProjectAggregator({
  projectId,
  boqs,
}: {
  projectId: string;
  boqs: AggBoqFull[];
}) {
  // Default: everything selected (the common case — "roll up the whole project").
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(boqs.map((b) => b.id)),
  );
  // Collapsed detail blocks (collapsed by default keeps a long project scannable).
  const [open, setOpen] = useState<Set<string>>(() => new Set());

  const totals = useMemo(() => {
    let subtotal = 0;
    let gst = 0;
    let grand = 0;
    let itemCount = 0;
    for (const b of boqs) {
      if (!selected.has(b.id)) continue;
      subtotal += b.subtotal;
      gst += b.total_gst;
      grand += b.grand_total;
      for (const s of b.sections) itemCount += s.items.length;
    }
    return { subtotal, gst, grand, itemCount };
  }, [boqs, selected]);

  const selectedBoqs = boqs.filter((b) => selected.has(b.id));
  const allSelected = selected.size === boqs.length && boqs.length > 0;
  const noneSelected = selected.size === 0;

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(boqs.map((b) => b.id)));
  }

  function toggleOpen(id: string) {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function expandAll() {
    setOpen(new Set(selectedBoqs.map((b) => b.id)));
  }
  function collapseAll() {
    setOpen(new Set());
  }

  // Export hrefs carry the current selection. Empty selection disables the
  // buttons, so `boqs` is always non-empty here.
  const selectedIds = [...selected].join(",");
  const xlsxHref = `/api/projects/${projectId}/aggregate/export?format=xlsx&boqs=${selectedIds}`;
  const pdfHref = `/api/projects/${projectId}/aggregate/export?format=pdf&boqs=${selectedIds}`;

  if (boqs.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
          <Layers className="h-8 w-8 text-muted-foreground/50" />
          <p className="text-sm text-muted-foreground">
            No BOQs in this project yet. Create a BOQ to aggregate it here.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* ---- Combined total + export ---- */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="text-lg">Summary estimate</CardTitle>
              <CardDescription>
                Live roll-up of {selected.size} of {boqs.length} BOQ
                {boqs.length === 1 ? "" : "s"} · {totals.itemCount} line item
                {totals.itemCount === 1 ? "" : "s"}.
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={xlsxHref}
                className={noneSelected ? "pointer-events-none" : ""}
                aria-disabled={noneSelected}
              >
                <Button variant="outline" size="sm" disabled={noneSelected}>
                  <FileSpreadsheet className="mr-2 h-4 w-4" />
                  Export Excel
                </Button>
              </a>
              <a
                href={pdfHref}
                target="_blank"
                rel="noopener noreferrer"
                className={noneSelected ? "pointer-events-none" : ""}
                aria-disabled={noneSelected}
              >
                <Button variant="outline" size="sm" disabled={noneSelected}>
                  <Printer className="mr-2 h-4 w-4" />
                  Export PDF
                </Button>
              </a>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-3">
            <TotalCell label="Subtotal" value={formatINR(totals.subtotal)} />
            <TotalCell label="GST" value={formatINR(totals.gst)} />
            <TotalCell
              label="Grand total"
              value={formatINR(totals.grand)}
              emphasise
            />
          </div>
        </CardContent>
      </Card>

      {/* ---- BOQ selection ---- */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-lg">BOQs in this project</CardTitle>
              <CardDescription>
                Tick the BOQs to include in the combined estimate and export.
              </CardDescription>
            </div>
            <button
              type="button"
              onClick={toggleAll}
              className="text-sm font-medium text-primary hover:underline"
            >
              {allSelected ? "Clear all" : "Select all"}
            </button>
          </div>
        </CardHeader>
        <CardContent>
          <ul className="divide-y">
            {boqs.map((b) => {
              const checked = selected.has(b.id);
              return (
                <li key={b.id}>
                  <label className="flex cursor-pointer items-center gap-3 py-3">
                    <input
                      type="checkbox"
                      className="h-4 w-4 shrink-0 accent-primary"
                      checked={checked}
                      onChange={() => toggle(b.id)}
                    />
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                      <FileText className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-medium">{b.title}</span>
                        <Badge variant={STATUS_VARIANT[b.status]}>
                          {BOQ_STATUS_LABELS[b.status]}
                        </Badge>
                      </div>
                      <div className="font-mono text-xs text-muted-foreground">
                        {b.boq_number ?? "—"}
                      </div>
                    </div>
                    <div className="shrink-0 text-right text-sm font-medium">
                      {formatINR(b.grand_total)}
                    </div>
                  </label>
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>

      {/* ---- All line items (every selected BOQ, every section, every item) ---- */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-lg">Aggregated line items</CardTitle>
              <CardDescription>
                Every item from the selected BOQs, grouped by BOQ and section.
              </CardDescription>
            </div>
            {selectedBoqs.length > 0 && (
              <div className="flex gap-3 text-sm font-medium text-primary">
                <button
                  type="button"
                  onClick={expandAll}
                  className="hover:underline"
                >
                  Expand all
                </button>
                <button
                  type="button"
                  onClick={collapseAll}
                  className="hover:underline"
                >
                  Collapse all
                </button>
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {selectedBoqs.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Select at least one BOQ above to see its items.
            </p>
          ) : (
            selectedBoqs.map((b) => (
              <BoqDetail
                key={b.id}
                boq={b}
                open={open.has(b.id)}
                onToggle={() => toggleOpen(b.id)}
              />
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function TotalCell({
  label,
  value,
  emphasise = false,
}: {
  label: string;
  value: string;
  emphasise?: boolean;
}) {
  return (
    <div className="bg-card px-4 py-3">
      <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </div>
      <div
        className={
          emphasise
            ? "mt-0.5 text-xl font-bold"
            : "mt-0.5 text-base font-semibold"
        }
      >
        {value}
      </div>
    </div>
  );
}

// One collapsible BOQ block: header (title, number, grand total) + on expand,
// a table of every item in every section with the section subtotals.
function BoqDetail({
  boq,
  open,
  onToggle,
}: {
  boq: AggBoqFull;
  open: boolean;
  onToggle: () => void;
}) {
  const itemCount = boq.sections.reduce((n, s) => n + s.items.length, 0);

  return (
    <div className="overflow-hidden rounded-lg border">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-3 bg-muted/40 px-4 py-3 text-left transition-colors hover:bg-muted/60"
      >
        {open ? (
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        ) : (
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
        )}
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{boq.title}</div>
          <div className="font-mono text-xs text-muted-foreground">
            {boq.boq_number ?? "—"} · {itemCount} item
            {itemCount === 1 ? "" : "s"}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="font-semibold">{formatINR(boq.grand_total)}</div>
          <div className="text-xs text-muted-foreground">incl. GST</div>
        </div>
      </button>

      {open && (
        <div className="space-y-4 p-4">
          {boq.sections.length === 0 ? (
            <p className="text-sm text-muted-foreground">No sections.</p>
          ) : (
            boq.sections.map((s) => (
              <div key={s.id}>
                <div className="mb-1 flex items-center gap-2 text-sm font-medium">
                  {s.section_name}
                  <span className="text-xs font-normal text-muted-foreground">
                    · {s.section_type}
                  </span>
                </div>
                <div className="overflow-x-auto rounded-md border">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                        <th className="px-3 py-2 font-medium">Item</th>
                        <th className="px-3 py-2 font-medium">Qty / Area</th>
                        <th className="px-3 py-2 text-right font-medium">Rate</th>
                        <th className="px-3 py-2 text-right font-medium">
                          Amount
                        </th>
                        <th className="px-3 py-2 text-right font-medium">GST</th>
                        <th className="px-3 py-2 text-right font-medium">
                          Total
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {s.items.length === 0 ? (
                        <tr>
                          <td
                            colSpan={6}
                            className="px-3 py-3 text-center text-muted-foreground"
                          >
                            No items.
                          </td>
                        </tr>
                      ) : (
                        s.items.map((it) => (
                          <tr
                            key={it.id}
                            className="border-b last:border-0 hover:bg-muted/30"
                          >
                            <td className="px-3 py-2">
                              <div className="font-medium">{it.item_name}</div>
                              {it.item_code && (
                                <div className="font-mono text-xs text-muted-foreground">
                                  {it.item_code}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2 text-muted-foreground">
                              {qtyOrArea(it)}
                            </td>
                            <td className="px-3 py-2 text-right">
                              {formatINR(it.architect_rate, true)}
                            </td>
                            <td className="px-3 py-2 text-right">
                              {formatINR(it.amount)}
                            </td>
                            <td className="px-3 py-2 text-right text-muted-foreground">
                              {it.gst_percent}%
                            </td>
                            <td className="px-3 py-2 text-right font-medium">
                              {formatINR(it.total_with_gst)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    <tfoot>
                      <tr className="border-t bg-muted/30">
                        <td
                          colSpan={5}
                          className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                        >
                          Section total
                        </td>
                        <td className="px-3 py-2 text-right font-semibold">
                          {formatINR(s.section_total)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
