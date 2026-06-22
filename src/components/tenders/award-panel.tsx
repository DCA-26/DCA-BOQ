"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatINR } from "@/lib/format";
import { type TenderStatus } from "@/lib/validations/tender";
import { awardTenderAction } from "@/app/(app)/tenders/award-actions";
import { Button } from "@/components/ui/button";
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

// =============================================================================
// Award L1 panel (Step 14). Sr/Admin only — rendered on the comparison matrix.
// Shows the award control once the deadline has passed, or the awarded outcome
// (with LOI downloads) once the tender is awarded. The single L1 case is one
// click; a tie (§12) requires the Sr to pick which tied bid to award.
// =============================================================================

export type AwardContractor = {
  bidId: string;
  contractorId: string;
  name: string;
  company: string | null;
  total: number; // effective total used for ranking (negotiated where finalized)
  submittedTotal?: number; // the bid as submitted, when it differs from `total`
  negotiated?: boolean; // a finalized negotiation set this bid's effective total
  isL1: boolean;
  isTie: boolean;
};

export function AwardPanel({
  tenderId,
  status,
  deadlinePassed,
  contractors,
  awardedBidId,
}: {
  tenderId: string;
  status: TenderStatus;
  deadlinePassed: boolean;
  contractors: AwardContractor[];
  awardedBidId: string | null;
}) {
  const router = useRouter();
  const [confirmBidId, setConfirmBidId] = useState<string | null>(null);
  const [selectedTie, setSelectedTie] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ---- Already awarded: show the outcome + LOI downloads. -------------------
  if (status === "awarded") {
    const winner = contractors.find((c) => c.bidId === awardedBidId) ?? null;
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Award</CardTitle>
          <CardDescription>This tender has been awarded.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="success">Awarded</Badge>
            {winner ? (
              <span className="text-sm">
                <span className="font-semibold">{winner.name}</span>
                {winner.company ? ` · ${winner.company}` : ""} —{" "}
                <span className="font-semibold">{formatINR(winner.total)}</span>
                <NegotiatedHint c={winner} />
              </span>
            ) : (
              <span className="text-sm text-muted-foreground">
                Awarded bid is no longer listed.
              </span>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            The Letter of Intent was issued to the awarded contractor and the other
            invited contractors were notified that the tender is closed.
          </p>
          <div className="flex flex-wrap gap-2">
            <a
              href={`/api/tenders/${tenderId}/loi/export?format=pdf`}
              target="_blank"
              rel="noreferrer"
            >
              <Button variant="outline" size="sm">
                Download LOI (PDF)
              </Button>
            </a>
            <a
              href={`/api/tenders/${tenderId}/loi/export?format=xlsx`}
              target="_blank"
              rel="noreferrer"
            >
              <Button variant="outline" size="sm">
                Rate schedule (Excel)
              </Button>
            </a>
          </div>
        </CardContent>
      </Card>
    );
  }

  // ---- Not awardable from here (e.g. cancelled): render nothing. ------------
  if (status !== "published" && status !== "under_evaluation") {
    return null;
  }

  const l1 = contractors.filter((c) => c.isL1);
  const hasTie = l1.length > 1;

  async function award(bidId: string) {
    setError(null);
    setBusy(true);
    const res = await awardTenderAction({ id: tenderId, bid_id: bidId });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setConfirmBidId(null);
    router.refresh();
  }

  let inner: React.ReactNode;
  if (contractors.length === 0) {
    inner = (
      <p className="text-sm text-muted-foreground">
        There are no submitted bids to award yet.
      </p>
    );
  } else if (!deadlinePassed) {
    inner = (
      <p className="text-sm text-muted-foreground">
        Awarding opens once the submission deadline has passed, so every bid is in
        before L1 is picked.
      </p>
    );
  } else if (hasTie) {
    inner = (
      <div className="space-y-3">
        <Alert>
          <AlertDescription>
            {l1.length} bids share the lowest total ({formatINR(l1[0].total)}).
            Select which one to award.
          </AlertDescription>
        </Alert>
        <div className="space-y-2">
          {l1.map((c) => (
            <label
              key={c.bidId}
              className="flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2.5"
            >
              <input
                type="radio"
                name="tie-award"
                className="h-4 w-4"
                checked={selectedTie === c.bidId}
                onChange={() => setSelectedTie(c.bidId)}
                disabled={busy}
              />
              <span className="text-sm">
                <span className="font-medium">{c.name}</span>
                {c.company ? ` · ${c.company}` : ""} — {formatINR(c.total)}
                <NegotiatedHint c={c} />
              </span>
            </label>
          ))}
        </div>
        <Button
          onClick={() => setConfirmBidId(selectedTie)}
          disabled={busy || !selectedTie}
        >
          Award selected bid
        </Button>
      </div>
    );
  } else {
    const winner = l1[0];
    inner = (
      <div className="space-y-3">
        <p className="text-sm">
          Lowest bid (L1):{" "}
          <span className="font-semibold">{winner.name}</span>
          {winner.company ? ` · ${winner.company}` : ""} —{" "}
          <span className="font-semibold">{formatINR(winner.total)}</span>
          <NegotiatedHint c={winner} />
        </p>
        <Button onClick={() => setConfirmBidId(winner.bidId)} disabled={busy}>
          Award L1
        </Button>
      </div>
    );
  }

  const confirmContractor =
    confirmBidId != null
      ? contractors.find((c) => c.bidId === confirmBidId) ?? null
      : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Award L1</CardTitle>
        <CardDescription>
          L1 is the lowest total — the negotiated total where a negotiation has
          been finalized, otherwise the submitted bid. Awarding is a manual step:
          it closes the tender, issues a Letter of Intent to the winner, and
          notifies the other contractors. This can&apos;t be undone.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {inner}
      </CardContent>

      <Dialog
        open={confirmBidId != null}
        onOpenChange={(o) => {
          if (!o) setConfirmBidId(null);
        }}
      >
        <DialogHeader
          title="Award this tender?"
          description={
            confirmContractor
              ? `${confirmContractor.name} will be awarded the tender at ${formatINR(
                  confirmContractor.total,
                )}. A Letter of Intent is issued and the other contractors are notified. This is final.`
              : "This will award the tender and close it."
          }
        />
        {error && (
          <Alert variant="destructive" className="mb-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => setConfirmBidId(null)}
            disabled={busy}
          >
            Back
          </Button>
          <Button
            onClick={() => confirmBidId && award(confirmBidId)}
            disabled={busy || !confirmBidId}
          >
            {busy ? "Awarding…" : "Confirm award"}
          </Button>
        </DialogFooter>
      </Dialog>
    </Card>
  );
}

// A subtle "(negotiated from ₹X)" note shown when a bid's ranking total comes
// from a finalized negotiation rather than the submitted amount.
function NegotiatedHint({ c }: { c: AwardContractor }) {
  if (!c.negotiated || c.submittedTotal == null || c.submittedTotal === c.total) {
    return null;
  }
  return (
    <span className="text-xs text-muted-foreground">
      {" "}
      (negotiated from {formatINR(c.submittedTotal)})
    </span>
  );
}
