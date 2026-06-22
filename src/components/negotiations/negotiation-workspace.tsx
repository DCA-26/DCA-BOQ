"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { formatINR, formatDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  saveNegotiationAction,
  setNegotiationStatusAction,
} from "@/app/(app)/negotiations/actions";

// =============================================================================
// Internal negotiation editor (Admin + Sr. Architect). Pick a submitted bid, then
// negotiate it down two ways:
//   • item level   — type a negotiated rate per line (or use the % helper).
//   • overall level — apply a single % across every line, and/or knock a lump-sum
//                     ₹ amount off the negotiated total.
// The original bid is never modified; saving writes to tender_negotiations.
// =============================================================================

export type NegBid = {
  id: string;
  name: string;
  company: string | null;
  total: number;
  isAwarded: boolean;
};

export type NegItem = {
  boq_item_id: string;
  section_name: string;
  item_name: string;
  unit: string;
  quantity: number;
  architect_rate: number;
};

export type BidItemInfo = { bid_item_id: string; quoted_rate: number };

export type NegVersion = {
  version_number: number;
  negotiated_total: number;
  overall_discount_pct: number;
  overall_discount_amount: number;
  notes: string | null;
  created_at: string;
};

export type ExistingNeg = {
  id: string;
  status: "draft" | "finalized";
  overall_discount_pct: number;
  overall_discount_amount: number;
  notes: string | null;
  items: Record<string, { negotiated_rate: number; remarks: string | null }>;
  versions: NegVersion[];
};

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function num(v: string): number {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
}

// Discount % a negotiated rate represents off the quoted rate (positive = cheaper).
function discountFromRate(quoted: number, rate: number): number {
  if (quoted <= 0) return 0;
  return round2(((quoted - rate) / quoted) * 100);
}

// Negotiated rate for a given discount % off the quoted rate (clamped ≥ 0).
function rateFromDiscount(quoted: number, discount: number): number {
  return Math.max(0, round2(quoted * (1 - discount / 100)));
}

export function NegotiationWorkspace({
  tenderId,
  bids,
  items,
  bidItems,
  negotiations,
}: {
  tenderId: string;
  bids: NegBid[];
  items: NegItem[];
  bidItems: Record<string, Record<string, BidItemInfo>>;
  negotiations: Record<string, ExistingNeg>;
}) {
  const router = useRouter();

  const defaultBid =
    bids.find((b) => b.isAwarded)?.id ?? bids[0]?.id ?? "";
  const [selectedBidId, setSelectedBidId] = useState(defaultBid);

  // Per-line editable state, keyed by bid_item_id. `disc` mirrors `rates` as a
  // percentage off the quoted rate — the two are kept in sync so a discount can
  // be applied either by typing a rate or by typing a % per line.
  const [rates, setRates] = useState<Record<string, string>>({});
  const [disc, setDisc] = useState<Record<string, string>>({});
  const [remarks, setRemarks] = useState<Record<string, string>>({});
  const [overallPct, setOverallPct] = useState("0");
  const [overallAmount, setOverallAmount] = useState("0");
  const [notes, setNotes] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  // Rows for the selected bid: an item the bid actually quoted, carrying its
  // bid_item_id (FK target) and the original quoted rate.
  const rows = useMemo(() => {
    const map = bidItems[selectedBidId] ?? {};
    return items
      .map((it) => {
        const info = map[it.boq_item_id];
        if (!info) return null;
        return { ...it, bid_item_id: info.bid_item_id, quoted_rate: info.quoted_rate };
      })
      .filter((r): r is NegItem & { bid_item_id: string; quoted_rate: number } => r !== null);
  }, [items, bidItems, selectedBidId]);

  const existing = negotiations[selectedBidId];
  const isFinalized = existing?.status === "finalized";

  // (Re)initialise the editable state whenever the selected bid changes —
  // seed from a saved negotiation if one exists, else from the quoted rates.
  useEffect(() => {
    const map = bidItems[selectedBidId] ?? {};
    const neg = negotiations[selectedBidId];
    const nextRates: Record<string, string> = {};
    const nextDisc: Record<string, string> = {};
    const nextRemarks: Record<string, string> = {};
    for (const it of items) {
      const info = map[it.boq_item_id];
      if (!info) continue;
      const savedItem = neg?.items[info.bid_item_id];
      const rate = savedItem ? savedItem.negotiated_rate : info.quoted_rate;
      nextRates[info.bid_item_id] = String(rate);
      nextDisc[info.bid_item_id] = String(discountFromRate(info.quoted_rate, rate));
      nextRemarks[info.bid_item_id] = savedItem?.remarks ?? "";
    }
    setRates(nextRates);
    setDisc(nextDisc);
    setRemarks(nextRemarks);
    setOverallPct(String(neg?.overall_discount_pct ?? 0));
    setOverallAmount(String(neg?.overall_discount_amount ?? 0));
    setNotes(neg?.notes ?? "");
    setError(null);
    setSaved(false);
  }, [selectedBidId, items, bidItems, negotiations]);

  // ---- live totals --------------------------------------------------------
  const totals = useMemo(() => {
    let quoted = 0;
    let negotiated = 0;
    for (const r of rows) {
      quoted += r.quoted_rate * r.quantity;
      negotiated += num(rates[r.bid_item_id] ?? "0") * r.quantity;
    }
    const lump = num(overallAmount);
    const grand = Math.max(0, negotiated - lump);
    const savings = quoted - grand;
    const savingsPct = quoted > 0 ? (savings / quoted) * 100 : 0;
    return { quoted, negotiated, lump, grand, savings, savingsPct };
  }, [rows, rates, overallAmount]);

  // Edit a single line by its RATE → re-derive its discount %.
  function setItemRate(bidItemId: string, value: string, quoted: number) {
    setRates((p) => ({ ...p, [bidItemId]: value }));
    setDisc((p) => ({ ...p, [bidItemId]: String(discountFromRate(quoted, num(value))) }));
    setSaved(false);
  }

  // Edit a single line by its DISCOUNT % → re-derive its rate (clamped ≥ 0).
  function setItemDisc(bidItemId: string, value: string, quoted: number) {
    setDisc((p) => ({ ...p, [bidItemId]: value }));
    setRates((p) => ({
      ...p,
      [bidItemId]: String(rateFromDiscount(quoted, num(value))),
    }));
    setSaved(false);
  }

  // Overall % is a LIVE lever: changing it cascades to every line's rate (and the
  // matching Disc %) immediately, so the totals reflect it without an extra click.
  // The % is baked into the per-line rates — that's the source of truth the award
  // engine reads (see lib/award.ts), so it must live in the rates, not on top.
  function changeOverallPct(value: string) {
    setOverallPct(value);
    const pct = num(value);
    setRates((prev) => {
      const next = { ...prev };
      for (const r of rows) next[r.bid_item_id] = String(rateFromDiscount(r.quoted_rate, pct));
      return next;
    });
    setDisc((prev) => {
      const next = { ...prev };
      for (const r of rows) next[r.bid_item_id] = String(pct);
      return next;
    });
    setSaved(false);
  }

  function resetToQuoted() {
    setRates((prev) => {
      const next = { ...prev };
      for (const r of rows) next[r.bid_item_id] = String(r.quoted_rate);
      return next;
    });
    setDisc((prev) => {
      const next = { ...prev };
      for (const r of rows) next[r.bid_item_id] = "0";
      return next;
    });
    setOverallPct("0");
    setOverallAmount("0");
    setSaved(false);
  }

  async function save(): Promise<string | null> {
    setError(null);
    setBusy(true);
    const res = await saveNegotiationAction({
      tender_id: tenderId,
      bid_id: selectedBidId,
      overall_discount_pct: num(overallPct),
      overall_discount_amount: num(overallAmount),
      notes,
      items: rows.map((r) => ({
        bid_item_id: r.bid_item_id,
        boq_item_id: r.boq_item_id,
        negotiated_rate: num(rates[r.bid_item_id] ?? "0"),
        remarks: remarks[r.bid_item_id] ?? "",
      })),
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return null;
    }
    setSaved(true);
    router.refresh();
    return res.negotiation_id;
  }

  async function finalize() {
    const id = await save();
    if (!id) return;
    setBusy(true);
    const res = await setNegotiationStatusAction({
      negotiation_id: id,
      status: "finalized",
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    router.refresh();
  }

  async function reopen() {
    if (!existing) return;
    setBusy(true);
    setError(null);
    const res = await setNegotiationStatusAction({
      negotiation_id: existing.id,
      status: "draft",
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    router.refresh();
  }

  if (bids.length === 0) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          No submitted bids yet. Once contractors submit bids you can negotiate
          them here.
        </CardContent>
      </Card>
    );
  }

  const selectedBid = bids.find((b) => b.id === selectedBidId);

  return (
    <div className="space-y-6">
      {/* ---- Bid picker ---- */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Choose a bid to negotiate</CardTitle>
          <CardDescription>
            Bids are listed lowest first. L1 is the lowest submitted total.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {bids.map((b, i) => {
            const active = b.id === selectedBidId;
            const neg = negotiations[b.id];
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => setSelectedBidId(b.id)}
                className={[
                  "rounded-lg border p-3 text-left transition-colors",
                  active
                    ? "border-primary bg-primary/5 ring-1 ring-primary"
                    : "hover:border-primary/40",
                ].join(" ")}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate font-medium">{b.name}</span>
                  <div className="flex shrink-0 gap-1">
                    {i === 0 && <Badge variant="success">L1</Badge>}
                    {b.isAwarded && <Badge variant="default">Awarded</Badge>}
                  </div>
                </div>
                {b.company && (
                  <div className="truncate text-xs text-muted-foreground">
                    {b.company}
                  </div>
                )}
                <div className="mt-2 text-sm font-semibold">
                  {formatINR(b.total)}
                </div>
                {neg && (
                  <div className="mt-1">
                    <Badge variant={neg.status === "finalized" ? "success" : "secondary"}>
                      {neg.status === "finalized" ? "Finalized" : "In progress"}
                    </Badge>
                  </div>
                )}
              </button>
            );
          })}
        </CardContent>
      </Card>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {saved && !error && (
        <Alert variant="success">
          <AlertDescription>Negotiation saved.</AlertDescription>
        </Alert>
      )}

      {/* ---- Per-item table ---- */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Line items{selectedBid ? ` — ${selectedBid.name}` : ""}
          </CardTitle>
          <CardDescription>
            Quoted rate is the contractor&apos;s bid. Set a per-line discount by
            editing either the negotiated rate or the Disc % — they stay in sync.
            The architect rate is shown for reference.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="py-2 pr-3 font-medium">Item</th>
                <th className="py-2 px-2 text-right font-medium">Qty</th>
                <th className="py-2 px-2 text-right font-medium">Architect</th>
                <th className="py-2 px-2 text-right font-medium">Quoted</th>
                <th className="py-2 px-2 text-right font-medium">Negotiated</th>
                <th className="py-2 px-2 text-right font-medium">Disc %</th>
                <th className="py-2 px-2 text-right font-medium">Line total</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const negRate = num(rates[r.bid_item_id] ?? "0");
                const lineNeg = negRate * r.quantity;
                const discPct = num(disc[r.bid_item_id] ?? "0");
                const prevSection = i > 0 ? rows[i - 1].section_name : null;
                return (
                  <Fragment key={r.bid_item_id}>
                    {r.section_name !== prevSection && (
                      <tr className="bg-muted/40">
                        <td
                          colSpan={7}
                          className="px-2 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                        >
                          {r.section_name}
                        </td>
                      </tr>
                    )}
                    <tr className="border-b last:border-0">
                      <td className="py-2 pr-3">
                        <div className="font-medium">{r.item_name}</div>
                        <div className="text-xs text-muted-foreground">{r.unit}</div>
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">{r.quantity}</td>
                      <td className="px-2 py-2 text-right tabular-nums text-muted-foreground">
                        {formatINR(r.architect_rate, true)}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {formatINR(r.quoted_rate, true)}
                      </td>
                      <td className="px-2 py-2 text-right">
                        <Input
                          type="number"
                          min={0}
                          step="0.01"
                          value={rates[r.bid_item_id] ?? ""}
                          onChange={(e) =>
                            setItemRate(r.bid_item_id, e.target.value, r.quoted_rate)
                          }
                          disabled={isFinalized || busy}
                          className="ml-auto h-8 w-28 text-right"
                        />
                      </td>
                      <td className="px-2 py-2 text-right">
                        <Input
                          type="number"
                          step="0.01"
                          value={disc[r.bid_item_id] ?? ""}
                          onChange={(e) =>
                            setItemDisc(r.bid_item_id, e.target.value, r.quoted_rate)
                          }
                          disabled={isFinalized || busy}
                          className={[
                            "ml-auto h-8 w-20 text-right",
                            discPct > 0
                              ? "text-emerald-600"
                              : discPct < 0
                                ? "text-red-600"
                                : "",
                          ].join(" ")}
                        />
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {formatINR(lineNeg, true)}
                      </td>
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* ---- Overall (column-level) discount ---- */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Overall discount</CardTitle>
          <CardDescription>
            The discount % applies live to every line. You can also take a
            lump-sum ₹ amount off the negotiated total.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="overall_pct">Discount % (all lines)</Label>
            <Input
              id="overall_pct"
              type="number"
              min={0}
              max={100}
              step="0.01"
              value={overallPct}
              onChange={(e) => changeOverallPct(e.target.value)}
              disabled={isFinalized || busy}
              className="w-36"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="overall_amount">Lump-sum off total (₹)</Label>
            <Input
              id="overall_amount"
              type="number"
              min={0}
              step="0.01"
              value={overallAmount}
              onChange={(e) => setOverallAmount(e.target.value)}
              disabled={isFinalized || busy}
              className="w-40"
            />
          </div>
          <Button
            type="button"
            variant="ghost"
            onClick={resetToQuoted}
            disabled={isFinalized || busy}
          >
            Reset to quoted
          </Button>
        </CardContent>
      </Card>

      {/* ---- Summary + actions ---- */}
      <Card>
        <CardContent className="space-y-4 py-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Summary label="Quoted total" value={formatINR(totals.quoted)} />
            <Summary label="Negotiated subtotal" value={formatINR(totals.negotiated)} />
            <Summary
              label="Rate discount"
              value={`− ${formatINR(totals.quoted - totals.negotiated)}`}
            />
            <Summary label="Lump-sum off" value={`− ${formatINR(totals.lump)}`} />
            <Summary
              label="Negotiated total"
              value={formatINR(totals.grand)}
              strong
            />
          </div>
          <div className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            Savings:{" "}
            <span className="font-semibold">{formatINR(totals.savings)}</span> (
            {totals.savingsPct.toFixed(1)}% off the quoted total)
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="neg_notes">Notes (optional)</Label>
            <Textarea
              id="neg_notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              disabled={isFinalized || busy}
              placeholder="Context for this negotiation"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {isFinalized ? (
              <>
                <Badge variant="success">Finalized</Badge>
                <Button type="button" variant="outline" onClick={reopen} disabled={busy}>
                  {busy ? "Working…" : "Re-open to edit"}
                </Button>
              </>
            ) : (
              <>
                <Button type="button" onClick={() => void save()} disabled={busy}>
                  {busy ? "Saving…" : "Save negotiation"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={finalize}
                  disabled={busy}
                >
                  Save &amp; finalize
                </Button>
              </>
            )}
          </div>
        </CardContent>
      </Card>

      {/* ---- Version history ---- */}
      {existing && existing.versions.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Version history</CardTitle>
            <CardDescription>
              Every save records a snapshot of this negotiation. Newest first.
            </CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">Version</th>
                  <th className="py-2 px-2 text-right font-medium">Overall %</th>
                  <th className="py-2 px-2 text-right font-medium">Lump-sum off</th>
                  <th className="py-2 px-2 text-right font-medium">Negotiated total</th>
                  <th className="py-2 px-2 font-medium">Saved</th>
                  <th className="py-2 pl-2 font-medium">Notes</th>
                </tr>
              </thead>
              <tbody>
                {existing.versions.map((v) => (
                  <tr key={v.version_number} className="border-b last:border-0">
                    <td className="py-2 pr-3 font-medium">v{v.version_number}</td>
                    <td className="px-2 py-2 text-right tabular-nums">
                      {v.overall_discount_pct}%
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">
                      {formatINR(v.overall_discount_amount)}
                    </td>
                    <td className="px-2 py-2 text-right font-semibold tabular-nums">
                      {formatINR(v.negotiated_total)}
                    </td>
                    <td className="px-2 py-2 text-muted-foreground">
                      {formatDate(v.created_at)}
                    </td>
                    <td className="py-2 pl-2 text-muted-foreground">
                      {v.notes ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Summary({
  label,
  value,
  strong,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div className="rounded-md border p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={strong ? "text-lg font-bold" : "text-base font-semibold"}>
        {value}
      </div>
    </div>
  );
}
