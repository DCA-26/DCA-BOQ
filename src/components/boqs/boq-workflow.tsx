"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Role } from "@/lib/roles";
import { type BoqStatus } from "@/lib/validations/boq";
import { formatDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
  submitBoqForReviewAction,
  dispatchBoqAction,
  returnBoqToDraftAction,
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
// revision actions live in the client portal (Step 8).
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
  const [returnOpen, setReturnOpen] = useState(false);

  const isReviewer = role === "admin" || role === "sr_architect";

  async function submit() {
    setError(null);
    setBusy(true);
    const res = await submitBoqForReviewAction({ boq_id: boq.id });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Workflow</CardTitle>
        <CardDescription>{describe(boq.status)}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {/* Latest note coming back from a review/revision cycle. */}
        {boq.status === "draft" && latestNote && (
          <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <div className="font-medium">Changes requested</div>
            <p className="mt-1 whitespace-pre-wrap">{latestNote}</p>
          </div>
        )}

        {boq.status === "revision_required" && boq.client_revision_note && (
          <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <div className="font-medium">Client requested a revision</div>
            <p className="mt-1 whitespace-pre-wrap">{boq.client_revision_note}</p>
          </div>
        )}

        {boq.status === "client_dispatched" && (
          <div className="rounded-md border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
            Sent to {boq.client_name ?? boq.client_email ?? "the client"}
            {boq.dispatch_date ? ` on ${formatDate(boq.dispatch_date)}` : ""}. Awaiting
            their approval.
          </div>
        )}

        {boq.status === "finalized" && (
          <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            This BOQ is finalized and locked. You can raise a tender from it in the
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
          {boq.status === "draft" && (
            <Button onClick={submit} disabled={busy}>
              {busy ? "Submitting…" : "Submit for review"}
            </Button>
          )}

          {boq.status === "internal_review" && isReviewer && (
            <>
              <Button onClick={() => setDispatchOpen(true)} disabled={busy}>
                Approve &amp; dispatch to client
              </Button>
              <Button
                variant="outline"
                onClick={() => setReturnOpen(true)}
                disabled={busy}
              >
                Send back for changes
              </Button>
            </>
          )}

          {boq.status === "internal_review" && !isReviewer && (
            <p className="text-sm text-muted-foreground">
              Submitted for review — awaiting a Senior Architect.
            </p>
          )}

          {boq.status === "revision_required" && isReviewer && (
            <>
              <Button onClick={() => setDispatchOpen(true)} disabled={busy}>
                Re-dispatch to client
              </Button>
              <Button
                variant="outline"
                onClick={() => setReturnOpen(true)}
                disabled={busy}
              >
                Re-open to edit
              </Button>
            </>
          )}
        </div>
      </CardContent>

      {/* Dispatch dialog */}
      <DispatchDialog
        open={dispatchOpen}
        onOpenChange={setDispatchOpen}
        boq={boq}
        onDone={() => router.refresh()}
      />

      {/* Return-to-draft dialog */}
      <ReturnDialog
        open={returnOpen}
        onOpenChange={setReturnOpen}
        boqId={boq.id}
        reopen={boq.status === "revision_required"}
        onDone={() => router.refresh()}
      />
    </Card>
  );
}

function describe(status: BoqStatus): string {
  switch (status) {
    case "draft":
      return "Build the BOQ, then submit it for internal review.";
    case "internal_review":
      return "Under internal review by a Senior Architect.";
    case "client_dispatched":
      return "Shared with the client for approval.";
    case "revision_required":
      return "The client asked for changes.";
    case "finalized":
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
        title="Dispatch BOQ to client"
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
            {busy ? "Dispatching…" : "Dispatch"}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}

function ReturnDialog({
  open,
  onOpenChange,
  boqId,
  reopen,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  boqId: string;
  reopen: boolean;
  onDone: () => void;
}) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const res = await returnBoqToDraftAction({ boq_id: boqId, note });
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
        title={reopen ? "Re-open for editing" : "Send back for changes"}
        description="The BOQ returns to draft. Your note is recorded and sent to the author."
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
            {busy ? "Saving…" : reopen ? "Re-open" : "Send back"}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}
