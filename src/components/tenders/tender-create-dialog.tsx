"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Dialog, DialogHeader, DialogFooter } from "@/components/ui/dialog";
import { createTenderAction } from "@/app/(app)/tenders/actions";

type FinalizedBoq = {
  id: string;
  title: string;
  boq_number: string | null;
  project_name: string | null;
};

// Raises a draft tender from a finalized BOQ, then routes into its detail page
// to invite contractors and publish. BOQ list is RLS-scoped + finalized-only.
export function TenderCreateDialog({ boqs }: { boqs: FinalizedBoq[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [boqId, setBoqId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [siteVisit, setSiteVisit] = useState(false);
  const [bidBond, setBidBond] = useState(false);
  const [bidBondAmount, setBidBondAmount] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const result = await createTenderAction({
      boq_id: boqId,
      title,
      description,
      site_visit_required: siteVisit,
      bid_bond_required: bidBond,
      bid_bond_amount: bidBond ? bidBondAmount : "",
      terms_conditions: "",
    });
    if (!result.ok) {
      setSubmitting(false);
      setError(result.error);
      return;
    }
    router.push(`/tenders/${result.id}`);
  }

  const noBoqs = boqs.length === 0;

  return (
    <>
      <Button onClick={() => setOpen(true)}>New tender</Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogHeader
          title="New tender"
          description="Raise a tender from a client-approved BOQ. A tender number is assigned automatically."
        />

        {error && (
          <Alert variant="destructive" className="mb-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {noBoqs ? (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              You don&apos;t have any approved BOQs yet. A BOQ must be approved
              by the client before you can raise a tender from it.
            </p>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Close
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="t_boq">Finalized BOQ</Label>
              <Select
                id="t_boq"
                value={boqId}
                onChange={(e) => {
                  const b = boqs.find((x) => x.id === e.target.value);
                  setBoqId(e.target.value);
                  if (b && !title) setTitle(b.title);
                }}
                disabled={submitting}
                required
              >
                <option value="">Select a BOQ…</option>
                {boqs.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title}
                    {b.boq_number ? ` (${b.boq_number})` : ""}
                    {b.project_name ? ` — ${b.project_name}` : ""}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="t_title">Tender title</Label>
              <Input
                id="t_title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Foundation works — invitation to bid"
                disabled={submitting}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="t_desc">Description (optional)</Label>
              <Textarea
                id="t_desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={submitting}
              />
            </div>

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={siteVisit}
                onChange={(e) => setSiteVisit(e.target.checked)}
                disabled={submitting}
              />
              Site visit required
            </label>

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={bidBond}
                onChange={(e) => setBidBond(e.target.checked)}
                disabled={submitting}
              />
              Bid bond required
            </label>

            {bidBond && (
              <div className="space-y-2">
                <Label htmlFor="t_bond">Bid bond amount (₹)</Label>
                <Input
                  id="t_bond"
                  type="number"
                  min={0}
                  value={bidBondAmount}
                  onChange={(e) => setBidBondAmount(e.target.value)}
                  placeholder="e.g. 50000"
                  disabled={submitting}
                />
              </div>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting || !boqId || title.trim().length < 2}>
                {submitting ? "Creating…" : "Create & manage"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </Dialog>
    </>
  );
}
