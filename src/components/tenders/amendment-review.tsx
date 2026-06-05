"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatDate, formatINR } from "@/lib/format";
import {
  AMENDMENT_STATUS_LABELS,
  type AmendmentStatus,
} from "@/lib/validations/amendment";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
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
import { resolveAmendmentAction } from "@/app/(app)/tenders/amendment-actions";

// Sr/Admin view of a contractor's proposal — the full picture, including the
// architect's original_rate (internal staff are NOT blind).
export type ReviewAmendment = {
  id: string;
  boq_item_id: string;
  item_name: string;
  contractor_name: string;
  original_rate: number;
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

// deviation% = (proposed - original) / original × 100. Mirrors the comparison
// matrix convention (CLAUDE.md §12) so the Sr reads negotiations the same way.
function deviation(original: number, proposed: number): number | null {
  if (!original) return null;
  return ((proposed - original) / original) * 100;
}

// Sr/Admin negotiation review surface (CLAUDE.md §7). Accept applies the proposed
// rate to the BOQ item (a surgical change — not a new version); decline records
// the outcome. Jr architects see this read-only (canResolve = false).
export function AmendmentReview({
  amendments,
  canResolve,
}: {
  amendments: ReviewAmendment[];
  canResolve: boolean;
}) {
  const router = useRouter();
  const [active, setActive] = useState<{
    amendment: ReviewAmendment;
    decision: "accepted" | "declined";
  } | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pending = amendments.filter((a) => a.status === "pending");
  const resolved = amendments.filter((a) => a.status !== "pending");

  function openDialog(
    amendment: ReviewAmendment,
    decision: "accepted" | "declined",
  ) {
    setActive({ amendment, decision });
    setNote("");
    setError(null);
  }

  async function confirm() {
    if (!active) return;
    setError(null);
    setBusy(true);
    const res = await resolveAmendmentAction({
      amendment_id: active.amendment.id,
      decision: active.decision,
      sr_response_note: note,
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setActive(null);
    router.refresh();
  }

  function Row({ a }: { a: ReviewAmendment }) {
    const dev = deviation(a.original_rate, a.proposed_rate);
    return (
      <div className="rounded-md border p-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="font-medium">{a.item_name}</div>
            <div className="text-xs text-muted-foreground">
              {a.contractor_name} · requested {formatDate(a.created_at)}
            </div>
          </div>
          <Badge variant={STATUS_VARIANT[a.status]}>
            {AMENDMENT_STATUS_LABELS[a.status]}
          </Badge>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
          <span className="text-muted-foreground">
            Current rate:{" "}
            <span className="font-medium text-foreground">
              {formatINR(a.original_rate, true)}
            </span>
          </span>
          <span className="text-muted-foreground">
            Proposed:{" "}
            <span className="font-medium text-foreground">
              {formatINR(a.proposed_rate, true)}
            </span>
          </span>
          {dev != null && (
            <span
              className={
                dev > 0
                  ? "font-medium text-red-600"
                  : dev < 0
                    ? "font-medium text-emerald-600"
                    : "font-medium text-muted-foreground"
              }
            >
              {dev > 0 ? "+" : ""}
              {dev.toFixed(1)}%
            </span>
          )}
        </div>

        {a.justification && (
          <p className="mt-2 text-sm text-muted-foreground">
            <span className="font-medium text-foreground">Justification: </span>
            {a.justification}
          </p>
        )}
        {a.status !== "pending" && a.sr_response_note && (
          <p className="mt-1 text-sm text-muted-foreground">
            <span className="font-medium text-foreground">Your response: </span>
            {a.sr_response_note}
          </p>
        )}

        {canResolve && a.status === "pending" && (
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => openDialog(a, "accepted")}>
              Accept
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => openDialog(a, "declined")}
            >
              Decline
            </Button>
          </div>
        )}
      </div>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Rate negotiations</CardTitle>
        <CardDescription>
          Contractor-proposed rate changes. Accepting updates the BOQ rate for
          that item.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {amendments.length === 0 ? (
          <p className="py-2 text-sm text-muted-foreground">
            No rate negotiations on this tender.
          </p>
        ) : (
          <>
            {pending.length > 0 && (
              <div className="space-y-3">
                <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Pending ({pending.length})
                </div>
                {pending.map((a) => (
                  <Row key={a.id} a={a} />
                ))}
              </div>
            )}
            {resolved.length > 0 && (
              <div className="space-y-3 pt-2">
                <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Resolved ({resolved.length})
                </div>
                {resolved.map((a) => (
                  <Row key={a.id} a={a} />
                ))}
              </div>
            )}
          </>
        )}
      </CardContent>

      <Dialog open={!!active} onOpenChange={(o) => !o && setActive(null)}>
        <DialogHeader
          title={
            active?.decision === "accepted"
              ? "Accept this rate?"
              : "Decline this request?"
          }
          description={
            active?.decision === "accepted"
              ? "The BOQ rate for this item will be updated to the proposed rate."
              : "The contractor's proposed rate will be declined. The current rate stays unchanged."
          }
        />
        {error && (
          <Alert variant="destructive" className="mb-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {active && (
          <div className="space-y-4">
            <div className="rounded-md border bg-muted/40 p-3 text-sm">
              <div className="font-medium">{active.amendment.item_name}</div>
              <div className="mt-1 text-muted-foreground">
                {formatINR(active.amendment.original_rate, true)} →{" "}
                <span className="font-medium text-foreground">
                  {formatINR(active.amendment.proposed_rate, true)}
                </span>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="am_response">Response note (optional)</Label>
              <Textarea
                id="am_response"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={3}
                placeholder="Optional note to the contractor"
                disabled={busy}
              />
            </div>
          </div>
        )}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => setActive(null)}
            disabled={busy}
          >
            Cancel
          </Button>
          <Button onClick={confirm} disabled={busy}>
            {busy
              ? "Saving…"
              : active?.decision === "accepted"
                ? "Accept & update rate"
                : "Decline request"}
          </Button>
        </DialogFooter>
      </Dialog>
    </Card>
  );
}
