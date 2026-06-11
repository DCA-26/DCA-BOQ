"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { formatDate, formatINR } from "@/lib/format";
import { type BidStatus } from "@/lib/validations/bid";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  saveBidDraftAction,
  submitBidAction,
} from "@/app/(app)/tenders/bid-actions";

export type BidItem = {
  id: string;
  item_name: string;
  short_description: string | null;
  unit: string;
  quantity: number;
};

export type ExistingBid = {
  status: BidStatus;
  remarks: string | null;
  total_quoted_amount: number;
  submitted_at: string | null;
} | null;

// The contractor's blind bid form (CLAUDE.md §9, mobile-first). They quote a rate
// per line item (item_name/unit/quantity ONLY — no architect rate, ever). The
// amount shown is a LIVE PREVIEW (rate × qty); the DB recomputes it as the source
// of truth. Saving keeps a draft; submitting locks the bid permanently. Once the
// bid is submitted, or the deadline passes, the form is read-only.
export function ContractorBidForm({
  tenderId,
  deadline,
  items,
  canBid,
  existingBid,
  existingRates,
  existingRemarks,
}: {
  tenderId: string;
  deadline: string | null;
  items: BidItem[];
  canBid: boolean;
  existingBid: ExistingBid;
  existingRates: Record<string, number | null>;
  existingRemarks: Record<string, string | null>;
}) {
  const router = useRouter();

  const submitted = existingBid?.status === "submitted";
  const locked = submitted || existingBid?.status === "withdrawn";
  const editable = canBid && !locked;

  const [rates, setRates] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const it of items) {
      const r = existingRates[it.id];
      init[it.id] = r != null ? String(r) : "";
    }
    return init;
  });
  const [itemRemarks, setItemRemarks] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const it of items) init[it.id] = existingRemarks[it.id] ?? "";
    return init;
  });
  const [remarks, setRemarks] = useState(existingBid?.remarks ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Live preview total — rate × qty, summed. Preview only; the DB is the truth.
  const { previewTotal, filledCount } = useMemo(() => {
    let total = 0;
    let filled = 0;
    for (const it of items) {
      const v = Number.parseFloat(rates[it.id] ?? "");
      if (Number.isFinite(v) && v > 0) {
        total += v * it.quantity;
        filled += 1;
      }
    }
    return { previewTotal: total, filledCount: filled };
  }, [rates, items]);

  const allFilled = items.length > 0 && filledCount === items.length;

  function payload() {
    return {
      tender_id: tenderId,
      remarks,
      items: items.map((it) => ({
        boq_item_id: it.id,
        quoted_rate: rates[it.id]?.trim() === "" ? 0 : Number(rates[it.id]),
        remarks: itemRemarks[it.id] ?? "",
      })),
    };
  }

  async function saveDraft() {
    setError(null);
    setNotice(null);
    setBusy(true);
    const res = await saveBidDraftAction(payload());
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setNotice("Draft saved.");
    router.refresh();
  }

  async function submit() {
    setError(null);
    setNotice(null);
    setBusy(true);
    const res = await submitBidAction(payload());
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      setConfirmOpen(false);
      return;
    }
    setConfirmOpen(false);
    router.refresh();
  }

  return (
    <div className="space-y-5">
      {/* Status banners */}
      {submitted && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <div className="font-medium">Your bid has been submitted.</div>
          <p className="mt-1">
            It is locked and under evaluation
            {existingBid?.submitted_at
              ? ` (submitted ${formatDate(existingBid.submitted_at)})`
              : ""}
            . No further changes can be made.
          </p>
        </div>
      )}

      {!locked && !canBid && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <div className="font-medium">Bidding is closed.</div>
          <p className="mt-1">
            {deadline
              ? `The submission deadline (${formatDate(deadline)}) has passed.`
              : "This tender is not open for bidding."}
          </p>
        </div>
      )}

      {editable && (
        <div className="rounded-md border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
          Enter your rate for each item below. Amounts update as you type — your
          final totals are confirmed by us on submission. Save a draft any time;
          submitting locks your bid.
          {deadline ? ` Deadline: ${formatDate(deadline)}.` : ""}
        </div>
      )}

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {notice && (
        <Alert>
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Your bid</CardTitle>
          <CardDescription>
            {items.length} item{items.length === 1 ? "" : "s"} to quote.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {items.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              No items listed.
            </p>
          ) : (
            items.map((it, i) => {
              const rate = Number.parseFloat(rates[it.id] ?? "");
              const lineAmount =
                Number.isFinite(rate) && rate > 0 ? rate * it.quantity : null;
              return (
                <div key={it.id} className="rounded-md border p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium">
                        <span className="text-muted-foreground">{i + 1}. </span>
                        {it.item_name}
                      </div>
                      {it.short_description && (
                        <div className="text-xs text-muted-foreground">
                          {it.short_description}
                        </div>
                      )}
                      <div className="text-xs text-muted-foreground">
                        Qty: {it.quantity} {it.unit}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] uppercase tracking-wide text-muted-foreground/70">
                        Amount
                      </div>
                      <div className="font-medium">
                        {lineAmount != null ? formatINR(lineAmount, true) : "—"}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-[160px_1fr]">
                    <div className="space-y-1">
                      <Label htmlFor={`rate_${it.id}`} className="text-xs">
                        Your rate (₹ / {it.unit})
                      </Label>
                      {editable ? (
                        <Input
                          id={`rate_${it.id}`}
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="0.01"
                          value={rates[it.id] ?? ""}
                          onChange={(e) =>
                            setRates((p) => ({ ...p, [it.id]: e.target.value }))
                          }
                          placeholder="0.00"
                          disabled={busy}
                        />
                      ) : (
                        <div className="text-sm font-medium">
                          {existingRates[it.id] != null
                            ? formatINR(existingRates[it.id], true)
                            : "—"}
                        </div>
                      )}
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor={`rem_${it.id}`} className="text-xs">
                        Remark (optional)
                      </Label>
                      {editable ? (
                        <Input
                          id={`rem_${it.id}`}
                          value={itemRemarks[it.id] ?? ""}
                          onChange={(e) =>
                            setItemRemarks((p) => ({
                              ...p,
                              [it.id]: e.target.value,
                            }))
                          }
                          placeholder="e.g. inclusive of transport"
                          disabled={busy}
                        />
                      ) : (
                        <div className="text-sm text-muted-foreground">
                          {existingRemarks[it.id] || "—"}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {/* Overall remarks */}
      {(editable || remarks) && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Bid remarks</CardTitle>
            <CardDescription>
              Any overall notes for your bid (optional).
            </CardDescription>
          </CardHeader>
          <CardContent>
            {editable ? (
              <Textarea
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                rows={3}
                placeholder="e.g. Rates valid for 30 days. GST extra as applicable."
                disabled={busy}
              />
            ) : (
              <p className="whitespace-pre-wrap text-sm text-muted-foreground">
                {remarks || "—"}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {/* Total */}
      <Card>
        <CardContent className="flex items-center justify-between py-5">
          <div>
            <div className="font-semibold">
              {locked ? "Total quoted" : "Total (preview)"}
            </div>
            {!locked && (
              <div className="text-xs text-muted-foreground">
                {filledCount} of {items.length} item
                {items.length === 1 ? "" : "s"} quoted
              </div>
            )}
          </div>
          <div className="text-lg font-bold">
            {locked
              ? formatINR(existingBid?.total_quoted_amount ?? 0, true)
              : formatINR(previewTotal, true)}
          </div>
        </CardContent>
      </Card>

      {/* Actions */}
      {editable && (
        <div className="sticky bottom-0 -mx-4 flex flex-wrap justify-end gap-2 border-t bg-background/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-md sm:border">
          <Button variant="outline" onClick={saveDraft} disabled={busy}>
            {busy ? "Saving…" : "Save draft"}
          </Button>
          <Button
            onClick={() => {
              setError(null);
              setConfirmOpen(true);
            }}
            disabled={busy || !allFilled}
          >
            Submit bid
          </Button>
        </div>
      )}

      {/* Submit confirmation */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogHeader
          title="Submit your bid?"
          description="Once submitted, your bid is locked and can't be changed."
        />
        <p className="text-sm text-muted-foreground">
          Total quoted:{" "}
          <span className="font-medium text-foreground">
            {formatINR(previewTotal, true)}
          </span>
        </p>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => setConfirmOpen(false)}
            disabled={busy}
          >
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy}>
            {busy ? "Submitting…" : "Yes, submit bid"}
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}
