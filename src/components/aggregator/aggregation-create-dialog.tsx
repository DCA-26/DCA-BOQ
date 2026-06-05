"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Dialog, DialogHeader, DialogFooter } from "@/components/ui/dialog";
import { createAggregationAction } from "@/app/(app)/aggregator/actions";

type ProjectOption = { id: string; name: string; project_code: string | null };

// Creates a named aggregation under a project the user can access, then routes
// into its editor. Project list is RLS-scoped server-side.
export function AggregationCreateDialog({ projects }: { projects: ProjectOption[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [projectId, setProjectId] = useState("");
  const [name, setName] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const result = await createAggregationAction({
      project_id: projectId,
      aggregation_name: name,
    });
    if (!result.ok) {
      setSubmitting(false);
      setError(result.error);
      return;
    }
    router.push(`/aggregator/${result.id}`);
  }

  const noProjects = projects.length === 0;

  return (
    <>
      <Button onClick={() => setOpen(true)}>New aggregation</Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogHeader
          title="New aggregation"
          description="Combine several BOQs from one project into a single rolled-up estimate."
        />

        {error && (
          <Alert variant="destructive" className="mb-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {noProjects ? (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              You don&apos;t have any projects yet. An aggregation must belong to
              a project you can access.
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
              <Label htmlFor="agg_project">Project</Label>
              <Select
                id="agg_project"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                disabled={submitting}
                required
              >
                <option value="">Select a project…</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.project_code ? ` (${p.project_code})` : ""}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="agg_name">Name</Label>
              <Input
                id="agg_name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. All Phase 1 BOQs"
                disabled={submitting}
                required
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting || !projectId || name.trim().length < 2}>
                {submitting ? "Creating…" : "Create & edit"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </Dialog>
    </>
  );
}
