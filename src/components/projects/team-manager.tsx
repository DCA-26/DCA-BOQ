"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  addTeamMemberAction,
  removeTeamMemberAction,
} from "@/app/(app)/projects/actions";

type Member = {
  id: string; // project_team row id
  user_id: string;
  full_name: string;
  email: string;
  role_in_project: string | null;
};

type Candidate = { id: string; full_name: string; email: string };

// Project-level team management (CLAUDE.md §3): the owning Sr. Architect (or
// Admin) assigns EXISTING Junior Architects. It does NOT create accounts.
export function TeamManager({
  projectId,
  members,
  candidates,
}: {
  projectId: string;
  members: Member[];
  candidates: Candidate[];
}) {
  const router = useRouter();
  const [userId, setUserId] = useState("");
  const [roleInProject, setRoleInProject] = useState("");
  const [busy, setBusy] = useState<string | null>(null); // "add" | member id
  const [error, setError] = useState<string | null>(null);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!userId) return;
    setError(null);
    setBusy("add");
    const result = await addTeamMemberAction({
      project_id: projectId,
      user_id: userId,
      role_in_project: roleInProject,
    });
    setBusy(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setUserId("");
    setRoleInProject("");
    router.refresh();
  }

  async function remove(id: string) {
    setError(null);
    setBusy(id);
    const result = await removeTeamMemberAction({ id, project_id: projectId });
    setBusy(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {members.length > 0 ? (
        <ul className="divide-y rounded-md border">
          {members.map((m) => (
            <li
              key={m.id}
              className="flex items-center justify-between gap-3 px-4 py-3"
            >
              <div className="min-w-0">
                <div className="truncate font-medium">{m.full_name}</div>
                <div className="truncate text-sm text-muted-foreground">
                  {m.email}
                  {m.role_in_project ? ` · ${m.role_in_project}` : ""}
                </div>
              </div>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => remove(m.id)}
                disabled={busy !== null}
              >
                {busy === m.id ? "…" : "Remove"}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-md border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
          No Junior Architects assigned yet.
        </p>
      )}

      <form
        onSubmit={add}
        className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
      >
        <div className="space-y-1.5">
          <Label htmlFor="assign_user">Assign Junior Architect</Label>
          <Select
            id="assign_user"
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            disabled={busy !== null || candidates.length === 0}
          >
            <option value="">
              {candidates.length === 0
                ? "No available architects"
                : "Select an architect…"}
            </option>
            {candidates.map((c) => (
              <option key={c.id} value={c.id}>
                {c.full_name} ({c.email})
              </option>
            ))}
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="role_in_project">Role on project (optional)</Label>
          <Input
            id="role_in_project"
            value={roleInProject}
            onChange={(e) => setRoleInProject(e.target.value)}
            placeholder="e.g. BOQ lead"
            disabled={busy !== null || candidates.length === 0}
          />
        </div>
        <Button type="submit" disabled={busy !== null || !userId}>
          {busy === "add" ? "Adding…" : "Add"}
        </Button>
      </form>
      {candidates.length === 0 && members.length === 0 && (
        <p className="text-xs text-muted-foreground">
          No active Junior Architects exist yet. An Admin can create them in
          Users.
        </p>
      )}
    </div>
  );
}
