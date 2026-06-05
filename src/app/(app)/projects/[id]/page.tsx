import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatINR } from "@/lib/format";
import {
  PROJECT_STATUS_LABELS,
  type ProjectStatus,
} from "@/lib/validations/project";
import type { Project } from "@/types/database";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ProjectFormDialog } from "@/components/projects/project-form-dialog";
import { TeamManager } from "@/components/projects/team-manager";

const STATUS_VARIANT: Record<
  ProjectStatus,
  "success" | "secondary" | "muted"
> = {
  active: "success",
  on_hold: "secondary",
  completed: "secondary",
  archived: "muted",
};

type TeamRow = {
  id: string;
  user_id: string;
  role_in_project: string | null;
  member: { full_name: string; email: string } | null;
};

// A single piece of project info: label + value (value hidden if empty).
function Field({ label, value }: { label: string; value: React.ReactNode }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-muted-foreground">
        {label}
      </dt>
      <dd className="mt-0.5 text-sm">{value}</dd>
    </div>
  );
}

export default async function ProjectDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const { userId, profile } = await requireRole([
    "admin",
    "sr_architect",
    "jr_architect",
  ]);

  const supabase = createClient();

  const { data: projectData } = await supabase
    .from("projects")
    .select("*, owner:profiles!sr_architect_id(full_name, email)")
    .eq("id", params.id)
    .maybeSingle();

  // RLS scopes visibility — no row means no access (or it doesn't exist).
  if (!projectData) notFound();

  const project = projectData as Project & {
    owner: { full_name: string; email: string } | null;
  };
  const status = project.status as ProjectStatus;

  // Owning Sr (or Admin) may edit the project and manage its team.
  const canManage =
    profile.role === "admin" || project.sr_architect_id === userId;

  const { data: teamData } = await supabase
    .from("project_team")
    .select(
      "id, user_id, role_in_project, member:profiles!user_id(full_name, email)",
    )
    .eq("project_id", project.id)
    .order("created_at", { ascending: true });

  const team = (teamData as TeamRow[] | null) ?? [];
  const members = team.map((t) => ({
    id: t.id,
    user_id: t.user_id,
    full_name: t.member?.full_name ?? "Unknown",
    email: t.member?.email ?? "",
    role_in_project: t.role_in_project,
  }));

  // Candidates to assign: active Jr. Architects not already on the team.
  let candidates: { id: string; full_name: string; email: string }[] = [];
  if (canManage) {
    const { data: jrs } = await supabase
      .from("profiles")
      .select("id, full_name, email")
      .eq("role", "jr_architect")
      .eq("is_active", true)
      .order("full_name", { ascending: true });
    const assigned = new Set(members.map((m) => m.user_id));
    candidates = (jrs ?? []).filter((j) => !assigned.has(j.id));
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/projects"
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          ← Back to projects
        </Link>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight">{project.name}</h1>
            <Badge variant={STATUS_VARIANT[status]}>
              {PROJECT_STATUS_LABELS[status]}
            </Badge>
          </div>
          <p className="font-mono text-sm text-muted-foreground">
            {project.project_code ?? "—"}
          </p>
        </div>
        {canManage && <ProjectFormDialog mode="edit" project={project} />}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Details</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Type" value={project.type} />
            <Field label="Location" value={project.location} />
            <Field label="Owner" value={project.owner?.full_name} />
            <Field label="Client" value={project.client_name} />
            <Field label="Client email" value={project.client_email} />
            <Field
              label="Budget estimate"
              value={
                project.budget_estimate != null
                  ? formatINR(project.budget_estimate)
                  : null
              }
            />
            <Field label="Start date" value={formatDate(project.start_date)} />
            <Field label="End date" value={formatDate(project.end_date)} />
          </dl>
          {project.description && (
            <div className="mt-4">
              <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                Description
              </dt>
              <dd className="mt-0.5 whitespace-pre-wrap text-sm">
                {project.description}
              </dd>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Team</CardTitle>
          <CardDescription>
            {canManage
              ? "Assign existing Junior Architects to this project. Accounts are created by an Admin in Users."
              : "Junior Architects assigned to this project."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {canManage ? (
            <TeamManager
              projectId={project.id}
              members={members}
              candidates={candidates}
            />
          ) : members.length > 0 ? (
            <ul className="divide-y rounded-md border">
              {members.map((m) => (
                <li key={m.id} className="px-4 py-3">
                  <div className="font-medium">{m.full_name}</div>
                  <div className="text-sm text-muted-foreground">
                    {m.email}
                    {m.role_in_project ? ` · ${m.role_in_project}` : ""}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              No Junior Architects assigned yet.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
