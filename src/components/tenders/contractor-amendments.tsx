"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { formatDate, formatINR } from "@/lib/format";
import {
  AMENDMENT_STATUS_LABELS,
  type AmendmentStatus,
} from "@/lib/validations/amendment";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Dialog, DialogHeader, DialogFooter } from "@/components/ui/dialog";
import { requestAmendmentAction } from "@/app/(app)/tenders/amendment-actions";

export type AmendmentItem = {
  id: string;
  item_name: string;
  unit: string;
  quantity: number;
};

// A contractor's own amendment — contractor-safe fields ONLY. original_rate (the
// architect's blind rate) is intentionally absent; the page never selects it.
export type ContractorAmendment = {
  id: string;
  boq_item_id: string;
  proposed_rate: number;
  justification: string | null;
  status: AmendmentStatus;
  sr_response_note: string | null;
  created_at: string;
  resolved_at: string | null;
};

type BadgeVariant = "default" | "secondary" | "success" | "muted" | "destructive";
const STATUS_VARIANT: Record<AmendmentStatus, BadgeVariant> = {
  pending: "secondary",
  accepted: "success",
  declined: "destructive",
};

// Contractor negotiation surface (CLAUDE.md §7). The contractor proposes a new
// rate on a single item they can see — they NEVER see the architect's rate, so
// they simply state the rate they'd like. Available only while the tender is open
// (published + before deadline). The Sr/Admin accepts or declines.
export function ContractorAmendments({
  tenderId,
  canBid,
  items,
  amendments,
}: {
  tenderId: string;
  canBid: boolean;
  items: AmendmentItem[];
  amendments: ContractorAmendment[];
}) {
  const router = useRouter();
  const itemById = useMemo(
    () => new Map(items.map((it) => [it.id, it])),
    [items],
  );

  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [itemId, setItemId] = useState("");
  const [rate, setRate] = useState("");
  const [justification, setJustification] = useState("");

  function reset() {
    setItemId("");
    setRate("");
    setJustification("");
    setError(null);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const res = await requestAmendmentAction({
      tender_id: tenderId,
      boq_item_id: itemId,
      proposed_rate: rate.trim() === "" ? 0 : Number(rate),
      justification,
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setOpen(false);
    reset();
    router.refresh();
  }

  const rateValue = Number.parseFloat(rate);
  const selectedItem = itemId ? itemById.get(itemId) : undefined;
  const previewAmount =
    selectedItem && Number.isFinite(rateValue) && rateValue > 0
      ? rateValue * selectedItem.quantity
      : null;
  const canSubmit =
    !!itemId && Number.isFinite(rateValue) && rateValue > 0 && !busy;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base">Rate negotiation</CardTitle>
            <CardDescription>
              Propose a different rate on any item. The architect will accept or
              decline it.
            </CardDescription>
          </div>
          {canBid && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                reset();
                setOpen(true);
              }}
              disabled={items.length === 0}
            >
              Request a rate change
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {amendments.length === 0 ? (
          <p className="py-2 text-sm text-muted-foreground">
            No rate negotiations yet.
          </p>
        ) : (
          amendments.map((a) => {
            const it = itemById.get(a.boq_item_id);
            return (
              <div key={a.id} className="rounded-md border p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium">
                      {it?.item_name ?? "Item"}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      Your proposed rate:{" "}
                      <span className="font-medium text-foreground">
                        {formatINR(a.proposed_rate, true)}
                      </span>
                      {it ? ` / ${it.unit}` : ""} · requested{" "}
                      {formatDate(a.created_at)}
                    </div>
                  </div>
                  <Badge variant={STATUS_VARIANT[a.status]}>
                    {AMENDMENT_STATUS_LABELS[a.status]}
                  </Badge>
                </div>
                {a.justification && (
                  <p className="mt-2 text-sm text-muted-foreground">
                    <span className="font-medium text-foreground">
                      Your note:{" "}
                    </span>
                    {a.justification}
                  </p>
                )}
                {a.status !== "pending" && a.sr_response_note && (
                  <p className="mt-1 text-sm text-muted-foreground">
                    <span className="font-medium text-foreground">
                      Architect&apos;s response:{" "}
                    </span>
                    {a.sr_response_note}
                  </p>
                )}
              </div>
            );
          })
        )}
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogHeader
          title="Request a rate change"
          description="Propose the rate you'd like for one item. The architect reviews every request."
        />
        {error && (
          <Alert variant="destructive" className="mb-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="am_item">Item</Label>
            <Select
              id="am_item"
              value={itemId}
              onChange={(e) => setItemId(e.target.value)}
              disabled={busy}
              required
            >
              <option value="">Select an item…</option>
              {items.map((it) => (
                <option key={it.id} value={it.id}>
                  {it.item_name} ({it.quantity} {it.unit})
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="am_rate">
              Your proposed rate{selectedItem ? ` (₹ / ${selectedItem.unit})` : " (₹)"}
            </Label>
            <Input
              id="am_rate"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              value={rate}
              onChange={(e) => setRate(e.target.value)}
              placeholder="0.00"
              disabled={busy}
              required
            />
            {previewAmount != null && (
              <p className="text-xs text-muted-foreground">
                At this rate, the line amount would be{" "}
                <span className="font-medium text-foreground">
                  {formatINR(previewAmount, true)}
                </span>
                .
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="am_note">Justification (optional)</Label>
            <Textarea
              id="am_note"
              value={justification}
              onChange={(e) => setJustification(e.target.value)}
              rows={3}
              placeholder="e.g. current market rate for this grade of material is higher"
              disabled={busy}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={!canSubmit}>
              {busy ? "Sending…" : "Send request"}
            </Button>
          </DialogFooter>
        </form>
      </Dialog>
    </Card>
  );
}
