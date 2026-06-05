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
import { createBoqAction } from "@/app/(app)/boqs/actions";

type ProjectOption = { id: string; name: string; project_code: string | null };

// Creates a draft BOQ against a project the user can access, then routes into
// the editor. Project list is RLS-scoped server-side (Jr sees only assigned).
export function BoqCreateDialog({ projects }: { projects: ProjectOption[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [projectId, setProjectId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");

  function reset() {
    setError(null);
    setProjectId("");
    setTitle("");
    setDescription("");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const result = await createBoqAction({
      project_id: projectId,
      title,
      description,
    });

    if (!result.ok) {
      setSubmitting(false);
      setError(result.error);
      return;
    }

    // Keep the spinner up through navigation into the new editor.
    router.push(`/boqs/${result.id}`);
  }

  const noProjects = projects.length === 0;

  return (
    <>
      <Button onClick={() => setOpen(true)}>New BOQ</Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogHeader
          title="New BOQ"
          description="Start a draft Bill of Quantities. A BOQ number is assigned automatically."
        />

        {error && (
          <Alert variant="destructive" className="mb-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {noProjects ? (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              You don&apos;t have any projects yet. A BOQ must belong to a
              project you can access.
            </p>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
              >
                Close
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="project_id">Project</Label>
              <Select
                id="project_id"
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
              <Label htmlFor="title">Title</Label>
              <Input
                id="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Foundation works"
                disabled={submitting}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="description">Description (optional)</Label>
              <Textarea
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={submitting}
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setOpen(false);
                  reset();
                }}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting || !projectId}>
                {submitting ? "Creating…" : "Create & edit"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </Dialog>
    </>
  );
}
