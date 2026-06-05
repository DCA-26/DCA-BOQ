"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatDate } from "@/lib/format";
import {
  INVITATION_STATUS_LABELS,
  type TenderStatus,
} from "@/lib/validations/tender";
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
import { Dialog, DialogHeader, DialogFooter } from "@/components/ui/dialog";
import {
  inviteContractorsAction,
  removeInvitationAction,
  publishTenderAction,
  updateTenderAction,
  cancelTenderAction,
  deleteTenderAction,
} from "@/app/(app)/tenders/actions";

export type ManagerInvitation = {
  id: string;
  contractor_id: string;
  status: string;
  email_sent_at: string | null;
  viewed_at: string | null;
  contractor: { full_name: string; email: string; company_name: string | null } | null;
};

export type ContractorOption = {
  id: string;
  full_name: string;
  email: string;
  company_name: string | null;
};

type ManagerTender = {
  id: string;
  status: TenderStatus;
  title: string;
  description: string | null;
  site_visit_required: boolean;
  bid_bond_required: boolean;
  bid_bond_amount: number | null;
  terms_conditions: string | null;
};

export function TenderManager({
  tender,
  invitations,
  contractors,
}: {
  tender: ManagerTender;
  invitations: ManagerInvitation[];
  contractors: ContractorOption[];
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const isDraft = tender.status === "draft";
  const isPublished = tender.status === "published";
  const invitedIds = new Set(invitations.map((i) => i.contractor_id));
  const available = contractors.filter((c) => !invitedIds.has(c.id));

  async function removeInvite(invitationId: string) {
    setError(null);
    setBusy(true);
    const res = await removeInvitationAction({
      tender_id: tender.id,
      invitation_id: invitationId,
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
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* Action bar */}
      <div className="flex flex-wrap gap-2">
        {isDraft && (
          <>
            <Button variant="outline" onClick={() => setEditOpen(true)} disabled={busy}>
              Edit details
            </Button>
            <Button variant="outline" onClick={() => setInviteOpen(true)} disabled={busy}>
              Invite contractors
            </Button>
            <Button onClick={() => setPublishOpen(true)} disabled={busy}>
              Publish tender
            </Button>
            <Button variant="destructive" onClick={() => setDeleteOpen(true)} disabled={busy}>
              Delete
            </Button>
          </>
        )}
        {isPublished && (
          <>
            <Button variant="outline" onClick={() => setInviteOpen(true)} disabled={busy}>
              Invite more
            </Button>
            <Button variant="destructive" onClick={() => setCancelOpen(true)} disabled={busy}>
              Cancel tender
            </Button>
          </>
        )}
      </div>

      {/* Invitations */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Invited contractors</CardTitle>
          <CardDescription>
            {invitations.length === 0
              ? "No contractors invited yet."
              : `${invitations.length} invited.`}
            {isDraft ? " Invite contractors, then publish." : ""}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {invitations.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              Use “Invite contractors” to add bidders.
            </p>
          ) : (
            <ul className="divide-y">
              {invitations.map((inv) => (
                <li
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium">
                      {inv.contractor?.full_name ?? "Contractor"}
                      {inv.contractor?.company_name
                        ? ` · ${inv.contractor.company_name}`
                        : ""}
                    </div>
                    <div className="truncate text-xs text-muted-foreground">
                      {inv.contractor?.email ?? "—"}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        inv.status === "bid_submitted"
                          ? "success"
                          : inv.status === "declined"
                            ? "destructive"
                            : inv.status === "viewed"
                              ? "secondary"
                              : "muted"
                      }
                    >
                      {INVITATION_STATUS_LABELS[inv.status] ?? inv.status}
                    </Badge>
                    {isDraft && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => removeInvite(inv.id)}
                        disabled={busy}
                      >
                        Remove
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <InviteDialog
        open={inviteOpen}
        onOpenChange={setInviteOpen}
        tenderId={tender.id}
        available={available}
        published={isPublished}
        onDone={() => router.refresh()}
      />
      <PublishDialog
        open={publishOpen}
        onOpenChange={setPublishOpen}
        tenderId={tender.id}
        canPublish={invitations.length > 0}
        onDone={() => router.refresh()}
      />
      <EditDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        tender={tender}
        onDone={() => router.refresh()}
      />
      <ConfirmDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title="Cancel this tender?"
        description="Bidding will close. Invited contractors will no longer be able to submit."
        confirmLabel="Cancel tender"
        onConfirm={async () => {
          const res = await cancelTenderAction({ id: tender.id });
          if (!res.ok) return res.error;
          router.refresh();
          return null;
        }}
      />
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete this draft tender?"
        description="This permanently removes the draft tender and its invitations."
        confirmLabel="Delete"
        onConfirm={async () => {
          const res = await deleteTenderAction({ id: tender.id });
          if (!res.ok) return res.error;
          router.push("/tenders");
          return null;
        }}
      />
    </div>
  );
}

function InviteDialog({
  open,
  onOpenChange,
  tenderId,
  available,
  published,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  tenderId: string;
  available: ContractorOption[];
  published: boolean;
  onDone: () => void;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function submit() {
    setError(null);
    setBusy(true);
    const res = await inviteContractorsAction({
      tender_id: tenderId,
      contractor_ids: [...selected],
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setSelected(new Set());
    onOpenChange(false);
    onDone();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogHeader
        title="Invite contractors"
        description={
          published
            ? "Newly invited contractors will be emailed right away."
            : "Add contractors now; they'll be emailed when you publish."
        }
      />
      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {available.length === 0 ? (
        <p className="py-4 text-sm text-muted-foreground">
          No more contractors available to invite. Admin adds contractor accounts
          under Users.
        </p>
      ) : (
        <ul className="max-h-72 divide-y overflow-y-auto">
          {available.map((c) => (
            <li key={c.id}>
              <label className="flex cursor-pointer items-center gap-3 py-2.5">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={selected.has(c.id)}
                  onChange={() => toggle(c.id)}
                  disabled={busy}
                />
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium">
                    {c.full_name}
                    {c.company_name ? ` · ${c.company_name}` : ""}
                  </div>
                  <div className="truncate text-xs text-muted-foreground">
                    {c.email}
                  </div>
                </div>
              </label>
            </li>
          ))}
        </ul>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          Cancel
        </Button>
        <Button onClick={submit} disabled={busy || selected.size === 0}>
          {busy ? "Inviting…" : `Invite ${selected.size || ""}`.trim()}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}

function PublishDialog({
  open,
  onOpenChange,
  tenderId,
  canPublish,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  tenderId: string;
  canPublish: boolean;
  onDone: () => void;
}) {
  const [deadline, setDeadline] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const res = await publishTenderAction({
      id: tenderId,
      submission_deadline: deadline,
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
        title="Publish tender"
        description="Invited contractors will be emailed and can submit bids until the deadline."
      />
      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {!canPublish ? (
        <p className="py-2 text-sm text-muted-foreground">
          Invite at least one contractor before publishing.
        </p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="t_deadline">Submission deadline</Label>
            <Input
              id="t_deadline"
              type="datetime-local"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              disabled={busy}
              required
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !deadline}>
              {busy ? "Publishing…" : "Publish"}
            </Button>
          </DialogFooter>
        </form>
      )}
    </Dialog>
  );
}

function EditDialog({
  open,
  onOpenChange,
  tender,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  tender: ManagerTender;
  onDone: () => void;
}) {
  const [title, setTitle] = useState(tender.title);
  const [description, setDescription] = useState(tender.description ?? "");
  const [siteVisit, setSiteVisit] = useState(tender.site_visit_required);
  const [bidBond, setBidBond] = useState(tender.bid_bond_required);
  const [bidBondAmount, setBidBondAmount] = useState(
    tender.bid_bond_amount != null ? String(tender.bid_bond_amount) : "",
  );
  const [terms, setTerms] = useState(tender.terms_conditions ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const res = await updateTenderAction({
      id: tender.id,
      title,
      description,
      site_visit_required: siteVisit,
      bid_bond_required: bidBond,
      bid_bond_amount: bidBond ? bidBondAmount : "",
      terms_conditions: terms,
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
      <DialogHeader title="Edit tender details" />
      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="e_title">Title</Label>
          <Input
            id="e_title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={busy}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="e_desc">Description</Label>
          <Textarea
            id="e_desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={busy}
          />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={siteVisit}
            onChange={(e) => setSiteVisit(e.target.checked)}
            disabled={busy}
          />
          Site visit required
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={bidBond}
            onChange={(e) => setBidBond(e.target.checked)}
            disabled={busy}
          />
          Bid bond required
        </label>
        {bidBond && (
          <div className="space-y-2">
            <Label htmlFor="e_bond">Bid bond amount (₹)</Label>
            <Input
              id="e_bond"
              type="number"
              min={0}
              value={bidBondAmount}
              onChange={(e) => setBidBondAmount(e.target.value)}
              disabled={busy}
            />
          </div>
        )}
        <div className="space-y-2">
          <Label htmlFor="e_terms">Terms &amp; conditions</Label>
          <Textarea
            id="e_terms"
            value={terms}
            onChange={(e) => setTerms(e.target.value)}
            disabled={busy}
          />
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy || title.trim().length < 2}>
            {busy ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}

function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => Promise<string | null>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setError(null);
    setBusy(true);
    const err = await onConfirm();
    if (err) {
      setBusy(false);
      setError(err);
      return;
    }
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogHeader title={title} description={description} />
      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          Back
        </Button>
        <Button variant="destructive" onClick={run} disabled={busy}>
          {busy ? "Working…" : confirmLabel}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
