"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Role } from "@/lib/roles";
import { BOQ_STATUS_LABELS, type BoqStatus } from "@/lib/validations/boq";
import { formatDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

type BadgeVariant = "default" | "secondary" | "success" | "muted" | "destructive";

const STATUS_VARIANT: Record<BoqStatus, BadgeVariant> = {
  draft: "muted",
  pending_sr_review: "secondary",
  revision_required: "destructive",
  sr_approved: "default",
  client_review: "default",
  client_revision: "destructive",
  client_approved: "success",
};
import { Dialog, DialogHeader, DialogFooter } from "@/components/ui/dialog";
import {
  submitBoqForReviewAction,
  srApproveBoqAction,
  requestBoqRevisionAction,
  dispatchBoqAction,
} from "@/app/(app)/boqs/workflow-actions";

type WorkflowBoq = {
  id: string;
  status: BoqStatus;
  client_name: string | null;
  client_email: string | null;
  validity_days: number | null;
  revision_count: number;
  dispatch_date: string | null;
  client_revision_note: string | null;
};

// Workflow action panel for a BOQ. What's shown depends on the BOQ's status and
// the viewer's role; the server actions re-check both. Client approve / request-
// revision actions live in the client portal.
export function BoqWorkflow({
  boq,
  role,
  latestNote,
}: {
  boq: WorkflowBoq;
  role: Role;
  latestNote: string | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dispatchOpen, setDispatchOpen] = useState(false);
  const [revisionOpen, setRevisionOpen] = useState(false);

  const isReviewer = role === "admin" || role === "sr_architect";
  const canResubmit =
    boq.status === "revision_required" || boq.status === "client_revision";

  async function run(action: () => Promise<{ ok: boolean; error?: string }>) {
    setError(null);
    setBusy(true);
    const res = await action();
    setBusy(false);
    if (!res.ok) {
      setError(res.error ?? "Something went wrong.");
      return;
    }
    router.refresh();
  }

  return (
    <Card>
      <CardHeader className="p-4">
        <CardTitle className="text-base">Approval Workflow</CardTitle>
        <CardDescription>{describe(boq.status)}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 p-4 pt-0">
        <div className="flex items-center justify-between rounded-lg border bg-muted/30 px-3 py-2">
          <span className="text-sm text-muted-foreground">Current status</span>
          <div className="flex items-center gap-2">
            <Badge variant={STATUS_VARIANT[boq.status]}>
              {BOQ_STATUS_LABELS[boq.status]}
            </Badge>
            <span className="text-xs font-medium text-muted-foreground">
              v{boq.revision_count + 1}
            </span>
          </div>
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {/* Sr's note when the BOQ was sent back for changes. */}
        {boq.status === "revision_required" && latestNote && (
          <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
            <div className="font-medium">Changes requested</div>
            <p className="mt-1 whitespace-pre-wrap">{latestNote}</p>
          </div>
        )}

        {/* Client's note when they asked for a revision. */}
        {boq.status === "client_revision" && boq.client_revision_note && (
          <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
            <div className="font-medium">Client requested a revision</div>
            <p className="mt-1 whitespace-pre-wrap">{boq.client_revision_note}</p>
          </div>
        )}

        {boq.status === "sr_approved" && (
          <div className="rounded-md border border-violet-200 bg-violet-50 px-3 py-2.5 text-sm text-violet-900">
            Internally approved. Send it to the client when you&apos;re ready.
          </div>
        )}

        {boq.status === "client_review" && (
          <div className="rounded-md border bg-muted/40 px-3 py-2.5 text-sm text-muted-foreground">
            Sent to {boq.client_name ?? boq.client_email ?? "the client"}
            {boq.dispatch_date ? ` on ${formatDate(boq.dispatch_date)}` : ""}. Awaiting
            their approval.
          </div>
        )}

        {boq.status === "client_approved" && (
          <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-900">
            This BOQ is approved and locked. You can raise a tender from it in the
            Tenders module.
          </div>
        )}

        {boq.revision_count > 0 && (
          <p className="text-xs text-muted-foreground">
            Revision cycle #{boq.revision_count}
          </p>
        )}

        {/* ---- Action buttons ---- */}
        <div className="flex flex-wrap gap-2">
          {(boq.status === "draft" || canResubmit) && (
            <Button
              onClick={() => run(() => submitBoqForReviewAction({ boq_id: boq.id }))}
              disabled={busy}
            >
              {busy
                ? "Submitting…"
                : canResubmit
                  ? "Resubmit for review"
                  : "Submit for review"}
            </Button>
          )}

          {boq.status === "pending_sr_review" && isReviewer && (
            <>
              <Button
                onClick={() => run(() => srApproveBoqAction({ boq_id: boq.id }))}
                disabled={busy}
              >
                Approve
              </Button>
              <Button
                variant="outline"
                onClick={() => setRevisionOpen(true)}
                disabled={busy}
              >
                Request revision
              </Button>
            </>
          )}

          {boq.status === "pending_sr_review" && !isReviewer && (
            <p className="text-sm text-muted-foreground">
              Submitted for review — awaiting a Senior Architect.
            </p>
          )}

          {boq.status === "sr_approved" && isReviewer && (
            <Button onClick={() => setDispatchOpen(true)} disabled={busy}>
              Send to client
            </Button>
          )}

          {boq.status === "sr_approved" && !isReviewer && (
            <p className="text-sm text-muted-foreground">
              Approved — a Senior Architect will send it to the client.
            </p>
          )}
        </div>
      </CardContent>

      {/* Send-to-client dialog */}
      <DispatchDialog
        open={dispatchOpen}
        onOpenChange={setDispatchOpen}
        boq={boq}
        onDone={() => router.refresh()}
      />

      {/* Sr request-revision dialog */}
      <RevisionDialog
        open={revisionOpen}
        onOpenChange={setRevisionOpen}
        boqId={boq.id}
        onDone={() => router.refresh()}
      />
    </Card>
  );
}

function describe(status: BoqStatus): string {
  switch (status) {
    case "draft":
      return "Build the BOQ, then submit it for review.";
    case "pending_sr_review":
      return "Awaiting review by a Senior Architect.";
    case "revision_required":
      return "Sent back for changes. Edit, then resubmit for review.";
    case "sr_approved":
      return "Internally approved — ready to send to the client.";
    case "client_review":
      return "Shared with the client for approval.";
    case "client_revision":
      return "The client asked for changes. Edit, then resubmit for review.";
    case "client_approved":
      return "Approved and locked.";
  }
}

function DispatchDialog({
  open,
  onOpenChange,
  boq,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  boq: WorkflowBoq;
  onDone: () => void;
}) {
  const [name, setName] = useState(boq.client_name ?? "");
  const [email, setEmail] = useState(boq.client_email ?? "");
  const [validity, setValidity] = useState(
    boq.validity_days != null ? String(boq.validity_days) : "",
  );
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const res = await dispatchBoqAction({
      boq_id: boq.id,
      client_name: name,
      client_email: email,
      validity_days: validity,
      message,
    });
    if (!res.ok) {
      setBusy(false);
      setError(res.error);
      return;
    }
    onOpenChange(false);
    onDone();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogHeader
        title="Send BOQ to client"
        description="The client receives an email with a link to review, approve, or request changes."
      />
      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="d_name">Client name</Label>
          <Input
            id="d_name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Suresh Patil"
            disabled={busy}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="d_email">Client email</Label>
          <Input
            id="d_email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="client@example.com"
            disabled={busy}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="d_validity">Validity (days, optional)</Label>
          <Input
            id="d_validity"
            type="number"
            min={1}
            value={validity}
            onChange={(e) => setValidity(e.target.value)}
            placeholder="e.g. 30"
            disabled={busy}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="d_message">Message to client (optional)</Label>
          <Textarea
            id="d_message"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            disabled={busy}
          />
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={busy}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={busy || !name || !email}>
            {busy ? "Sending…" : "Send to client"}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}

function RevisionDialog({
  open,
  onOpenChange,
  boqId,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  boqId: string;
  onDone: () => void;
}) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const res = await requestBoqRevisionAction({ boq_id: boqId, note });
    if (!res.ok) {
      setBusy(false);
      setError(res.error);
      return;
    }
    onOpenChange(false);
    onDone();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogHeader
        title="Request a revision"
        description="The BOQ goes back to the author for changes. Your note is recorded and sent to them."
      />
      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="r_note">Note</Label>
          <Textarea
            id="r_note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="What needs to change?"
            disabled={busy}
            required
          />
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={busy}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={busy || note.trim().length < 3}>
            {busy ? "Saving…" : "Request revision"}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}
