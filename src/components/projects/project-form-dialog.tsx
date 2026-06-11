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
import {
  PROJECT_STATUSES,
  PROJECT_STATUS_LABELS,
  PROJECT_TYPES,
  PROJECT_TYPE_LABELS,
  type ProjectStatus,
} from "@/lib/validations/project";
import {
  createProjectAction,
  updateProjectAction,
} from "@/app/(app)/projects/actions";
import type { Project } from "@/types/database";

type OwnerOption = { id: string; full_name: string };

type Props =
  | {
      mode: "create";
      project?: undefined;
      // Admins choose the owner from this list; Sr. Architects own their own.
      canChooseOwner: boolean;
      srArchitects: OwnerOption[];
    }
  | {
      mode: "edit";
      project: Project;
      canChooseOwner?: undefined;
      srArchitects?: undefined;
    };

export function ProjectFormDialog(props: Props) {
  const router = useRouter();
  const editing = props.mode === "edit";
  const project = props.project;
  const canChooseOwner = props.mode === "create" && props.canChooseOwner;
  const srArchitects = props.mode === "create" ? props.srArchitects : [];

  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState(project?.name ?? "");
  const [description, setDescription] = useState(project?.description ?? "");
  const [location, setLocation] = useState(project?.location ?? "");
  const [type, setType] = useState(project?.type ?? "");
  const [status, setStatus] = useState<ProjectStatus>(
    (project?.status as ProjectStatus) ?? "active",
  );
  const [ownerId, setOwnerId] = useState(srArchitects[0]?.id ?? "");
  const [clientName, setClientName] = useState(project?.client_name ?? "");
  const [clientEmail, setClientEmail] = useState(project?.client_email ?? "");
  const [budget, setBudget] = useState(
    project?.budget_estimate != null ? String(project.budget_estimate) : "",
  );
  const [startDate, setStartDate] = useState(project?.start_date ?? "");
  const [endDate, setEndDate] = useState(project?.end_date ?? "");

  function reset() {
    setError(null);
    if (!editing) {
      setName("");
      setDescription("");
      setLocation("");
      setType("");
      setStatus("active");
      setOwnerId(srArchitects[0]?.id ?? "");
      setClientName("");
      setClientEmail("");
      setBudget("");
      setStartDate("");
      setEndDate("");
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const payload = {
      name,
      description,
      location,
      type,
      status,
      client_name: clientName,
      client_email: clientEmail,
      budget_estimate: budget,
      start_date: startDate,
      end_date: endDate,
    };

    const result = editing
      ? await updateProjectAction({ id: project!.id, ...payload })
      : await createProjectAction({
          ...payload,
          ...(canChooseOwner ? { sr_architect_id: ownerId } : {}),
        });

    setSubmitting(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    setOpen(false);
    reset();
    if (!editing && "id" in result) {
      router.push(`/projects/${result.id}`);
      return;
    }
    router.refresh();
  }

  return (
    <>
      {editing ? (
        <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
          Edit project
        </Button>
      ) : (
        <Button onClick={() => setOpen(true)}>New project</Button>
      )}

      <Dialog open={open} onOpenChange={setOpen} className="max-w-lg">
        <DialogHeader
          title={editing ? "Edit project" : "New project"}
          description={
            editing
              ? "Update project details and status."
              : "Create a project. A project code is assigned automatically."
          }
        />

        {error && (
          <Alert variant="destructive" className="mb-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
            {editing && project?.project_code && (
              <div className="space-y-1.5">
                <Label htmlFor="project_code">Project code</Label>
                <Input id="project_code" value={project.project_code} disabled />
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="name">Project name</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={submitting}
                required
              />
            </div>

            {canChooseOwner && (
              <div className="space-y-1.5">
                <Label htmlFor="owner">Owner (Senior Architect)</Label>
                <Select
                  id="owner"
                  value={ownerId}
                  onChange={(e) => setOwnerId(e.target.value)}
                  disabled={submitting}
                  required
                >
                  <option value="" disabled>
                    Select an owner…
                  </option>
                  {srArchitects.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.full_name}
                    </option>
                  ))}
                </Select>
                {srArchitects.length === 0 && (
                  <p className="text-xs text-muted-foreground">
                    No active Senior Architects yet — create one in Users first.
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="type">Type</Label>
                <Select
                  id="type"
                  value={type}
                  onChange={(e) => setType(e.target.value)}
                  disabled={submitting}
                >
                  <option value="">—</option>
                  {PROJECT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {PROJECT_TYPE_LABELS[t]}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="location">Location</Label>
                <Input
                  id="location"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  disabled={submitting}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="status">Status</Label>
                <Select
                  id="status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                  disabled={submitting}
                >
                  {PROJECT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {PROJECT_STATUS_LABELS[s]}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="client_name">Client name</Label>
              <Input
                id="client_name"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                disabled={submitting}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="description">Description</Label>
              <Textarea
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={submitting}
              />
            </div>
          </div>

          {/* Edit-only details — kept out of the fast create flow. Client email
              is otherwise captured at BOQ dispatch (CLAUDE.md §9). */}
          {editing && (
            <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
              <div className="space-y-1.5">
                <Label htmlFor="client_email">Client email</Label>
                <Input
                  id="client_email"
                  type="email"
                  value={clientEmail}
                  onChange={(e) => setClientEmail(e.target.value)}
                  placeholder="Used to match the client's portal access"
                  disabled={submitting}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="budget">Budget (₹)</Label>
                  <Input
                    id="budget"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                    placeholder="0.00"
                    disabled={submitting}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="start_date">Start date</Label>
                  <Input
                    id="start_date"
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    disabled={submitting}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="end_date">End date</Label>
                  <Input
                    id="end_date"
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    disabled={submitting}
                  />
                </div>
              </div>
            </div>
          )}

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
            <Button type="submit" disabled={submitting}>
              {submitting
                ? "Saving…"
                : editing
                  ? "Save changes"
                  : "Create project"}
            </Button>
          </DialogFooter>
        </form>
      </Dialog>
    </>
  );
}
