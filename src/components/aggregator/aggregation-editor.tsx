"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { formatINR } from "@/lib/format";
import { BOQ_STATUS_LABELS, type BoqStatus } from "@/lib/validations/boq";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import {
  setAggregationBoqsAction,
  renameAggregationAction,
  deleteAggregationAction,
} from "@/app/(app)/aggregator/actions";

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

export type AggBoq = {
  id: string;
  boq_number: string | null;
  title: string;
  status: BoqStatus;
  subtotal: number;
  total_gst: number;
  grand_total: number;
};

export function AggregationEditor({
  aggregation,
  projectName,
  boqs,
  initialSelected,
}: {
  aggregation: { id: string; aggregation_name: string; project_id: string };
  projectName: string | null;
  boqs: AggBoq[];
  initialSelected: string[];
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(initialSelected),
  );
  const [savedSelected, setSavedSelected] = useState<Set<string>>(
    () => new Set(initialSelected),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const dirty = useMemo(() => {
    if (selected.size !== savedSelected.size) return true;
    for (const id of selected) if (!savedSelected.has(id)) return true;
    return false;
  }, [selected, savedSelected]);

  // Live combined totals from the current (unsaved) selection.
  const totals = useMemo(() => {
    let subtotal = 0;
    let gst = 0;
    let grand = 0;
    for (const b of boqs) {
      if (selected.has(b.id)) {
        subtotal += b.subtotal;
        gst += b.total_gst;
        grand += b.grand_total;
      }
    }
    return { subtotal, gst, grand };
  }, [boqs, selected]);

  function toggle(id: string) {
    setError(null);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function save() {
    setError(null);
    setSaving(true);
    const res = await setAggregationBoqsAction({
      aggregation_id: aggregation.id,
      boq_ids: [...selected],
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setSavedSelected(new Set(selected));
    router.refresh();
  }

  const exportBase = `/api/aggregations/${aggregation.id}/export`;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {aggregation.aggregation_name}
          </h1>
          <p className="text-muted-foreground">
            {projectName ?? "—"} · {savedSelected.size} BOQ(s) included
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setRenameOpen(true)}>
            Rename
          </Button>
          <Button variant="destructive" onClick={() => setDeleteOpen(true)}>
            Delete
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* Combined totals */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Combined total</CardTitle>
          <CardDescription>
            Live roll-up of the selected BOQs.
            {dirty ? " Unsaved changes — save to export." : ""}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <Row label="Subtotal" value={formatINR(totals.subtotal)} />
          <Row label="GST" value={formatINR(totals.gst)} />
          <div className="flex items-center justify-between border-t pt-2">
            <span className="font-semibold">Grand total</span>
            <span className="text-lg font-bold">{formatINR(totals.grand)}</span>
          </div>
          <div className="flex flex-wrap gap-2 pt-3">
            <Button onClick={save} disabled={saving || !dirty}>
              {saving ? "Saving…" : dirty ? "Save selection" : "Saved"}
            </Button>
            <a
              href={`${exportBase}?format=xlsx`}
              className={dirty ? "pointer-events-none" : ""}
              aria-disabled={dirty}
            >
              <Button variant="outline" disabled={dirty || selected.size === 0}>
                Export Excel
              </Button>
            </a>
            <a
              href={`${exportBase}?format=pdf`}
              target="_blank"
              rel="noopener noreferrer"
              className={dirty ? "pointer-events-none" : ""}
              aria-disabled={dirty}
            >
              <Button variant="outline" disabled={dirty || selected.size === 0}>
                Export PDF
              </Button>
            </a>
          </div>
        </CardContent>
      </Card>

      {/* BOQ picker */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">BOQs in this project</CardTitle>
          <CardDescription>
            Tick the BOQs to include in this aggregation.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {boqs.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              This project has no BOQs yet.
            </p>
          ) : (
            <ul className="divide-y">
              {boqs.map((b) => {
                const checked = selected.has(b.id);
                return (
                  <li key={b.id}>
                    <label className="flex cursor-pointer items-center gap-3 py-3">
                      <input
                        type="checkbox"
                        className="h-4 w-4 shrink-0"
                        checked={checked}
                        onChange={() => toggle(b.id)}
                        disabled={saving}
                      />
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
          )}
        </CardContent>
      </Card>

      <RenameDialog
        open={renameOpen}
        onOpenChange={setRenameOpen}
        id={aggregation.id}
        current={aggregation.aggregation_name}
        onDone={() => router.refresh()}
      />

      <DeleteDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        id={aggregation.id}
        name={aggregation.aggregation_name}
        onDone={() => router.push("/aggregator")}
      />
    </div>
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

function RenameDialog({
  open,
  onOpenChange,
  id,
  current,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  id: string;
  current: string;
  onDone: () => void;
}) {
  const [name, setName] = useState(current);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const res = await renameAggregationAction({ id, aggregation_name: name });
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
      <DialogHeader title="Rename aggregation" />
      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="rename_agg">Name</Label>
          <Input
            id="rename_agg"
            value={name}
            onChange={(e) => setName(e.target.value)}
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
          <Button type="submit" disabled={busy || name.trim().length < 2}>
            {busy ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}

function DeleteDialog({
  open,
  onOpenChange,
  id,
  name,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  id: string;
  name: string;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setError(null);
    setBusy(true);
    const res = await deleteAggregationAction({ id });
    if (!res.ok) {
      setBusy(false);
      setError(res.error);
      return;
    }
    onDone();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogHeader
        title="Delete aggregation?"
        description={`"${name}" will be removed. The BOQs themselves are not affected.`}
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
          onClick={() => onOpenChange(false)}
          disabled={busy}
        >
          Cancel
        </Button>
        <Button variant="destructive" onClick={remove} disabled={busy}>
          {busy ? "Deleting…" : "Delete"}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
