import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Building2,
  Calendar,
  FileText,
  MapPin,
  User,
} from "lucide-react";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatINR } from "@/lib/format";
import {
  PROJECT_STATUS_LABELS,
  projectTypeLabel,
  type ProjectStatus,
} from "@/lib/validations/project";
import { BOQ_STATUS_LABELS, type BoqStatus } from "@/lib/validations/boq";
import type { Project } from "@/types/database";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ProjectFormDialog } from "@/components/projects/project-form-dialog";
import { DeleteProjectButton } from "@/components/projects/delete-project-button";
import { ProjectTabs } from "@/components/projects/project-tabs";
import { TeamManager } from "@/components/projects/team-manager";
import { BoqCreateDialog } from "@/components/boqs/boq-create-dialog";

const STATUS_VARIANT: Record<
  ProjectStatus,
  "success" | "secondary" | "muted"
> = {
  draft: "muted",
  active: "success",
  on_hold: "secondary",
  completed: "secondary",
  cancelled: "muted",
  archived: "muted",
};

// Per-status dot colour for the title chip (mirrors the projects list palette).
const STATUS_DOT: Record<ProjectStatus, string> = {
  draft: "bg-slate-400",
  active: "bg-emerald-500",
  on_hold: "bg-amber-500",
  completed: "bg-blue-500",
  cancelled: "bg-rose-500",
  archived: "bg-zinc-400",
};

type BadgeVariant = "default" | "secondary" | "success" | "muted" | "destructive";
const BOQ_STATUS_VARIANT: Record<BoqStatus, BadgeVariant> = {
  draft: "muted",
  pending_sr_review: "secondary",
  revision_required: "destructive",
  sr_approved: "default",
  client_review: "default",
  client_revision: "destructive",
  client_approved: "success",
};

type TeamRow = {
  id: string;
  user_id: string;
  role_in_project: string | null;
  member: { full_name: string; email: string } | null;
};

type BoqRow = {
  id: string;
  boq_number: string | null;
  title: string;
  status: BoqStatus;
  grand_total: number;
  revision_count: number | null;
  creator: { full_name: string; email: string } | null;
};

// A compact cell in the hero meta strip: small inline icon + label + value.
// Cells sit in a gap-px grid over a border background, so each is divided by a
// hairline with no heavy tiles.
function MetaItem({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof MapPin;
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-2.5 bg-card px-4 py-3">
      <Icon className="h-4 w-4 shrink-0 text-muted-foreground/70" />
      <div className="min-w-0">
        <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          {label}
        </div>
        <div className="truncate text-sm font-medium">{value || "—"}</div>
      </div>
    </div>
  );
}

// A label + value used in the Overview details grid (hidden when empty).
function Field({ label, value }: { label: string; value: React.ReactNode }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </dt>
      <dd className="mt-0.5 truncate text-sm font-medium">{value}</dd>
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

  // ---- Team ----------------------------------------------------------------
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

  // ---- BOQs ----------------------------------------------------------------
  const { data: boqData } = await supabase
    .from("boqs")
    .select(
      "id, boq_number, title, status, grand_total, revision_count, creator:profiles!created_by(full_name, email)",
    )
    .eq("project_id", project.id)
    .order("created_at", { ascending: false });
  const boqs = (boqData as BoqRow[] | null) ?? [];

  // ---- Tab panels ----------------------------------------------------------
  const overviewPanel = (
    <Card>
      <CardContent className="p-5">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-4">
          <Field label="Type" value={projectTypeLabel(project.type)} />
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
          <div className="mt-5 border-t pt-4">
            <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Description
            </dt>
            <dd className="mt-1 whitespace-pre-wrap text-sm">
              {project.description}
            </dd>
          </div>
        )}
      </CardContent>
    </Card>
  );

  const teamPanel = (
    <Card>
      <CardContent className="pt-6">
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
  );

  const boqsPanel = (
    <Card>
      <CardContent className="pt-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">
              Bills of Quantities
            </h2>
            <p className="text-sm text-muted-foreground">
              {boqs.length} BOQ{boqs.length === 1 ? "" : "s"} in this project
            </p>
          </div>
          <BoqCreateDialog
            projects={[
              {
                id: project.id,
                name: project.name,
                project_code: project.project_code,
              },
            ]}
          />
        </div>

        {boqs.length === 0 ? (
          <div className="rounded-md border border-dashed py-10 text-center text-sm text-muted-foreground">
            No BOQs yet. Click “New BOQ” to start the first one.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-3 py-2 font-medium">BOQ Title</th>
                  <th className="px-3 py-2 font-medium">Version</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 text-right font-medium">
                    Total Amount
                  </th>
                  <th className="px-3 py-2 font-medium">Created By</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {boqs.map((b) => (
                  <tr
                    key={b.id}
                    className="border-b last:border-0 hover:bg-muted/40"
                  >
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                          <FileText className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="truncate font-medium text-foreground">
                            {b.title}
                          </div>
                          <div className="truncate font-mono text-xs text-muted-foreground">
                            {b.boq_number ?? "—"}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-muted-foreground">
                      v{(b.revision_count ?? 0) + 1}
                    </td>
                    <td className="px-3 py-3">
                      <Badge variant={BOQ_STATUS_VARIANT[b.status]}>
                        {BOQ_STATUS_LABELS[b.status]}
                      </Badge>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <div className="font-medium">
                        {formatINR(b.grand_total)}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        incl. GST
                      </div>
                    </td>
                    <td className="px-3 py-3 text-muted-foreground">
                      <span className="block max-w-[14rem] truncate">
                        {b.creator?.email ?? "—"}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <Button asChild variant="link" size="sm">
                        <Link href={`/boqs/${b.id}`}>Edit</Link>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-6">
      <Link
        href="/projects"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to projects
      </Link>

      {/* ---- Hero header ---- */}
      <Card className="overflow-hidden">
        <CardContent className="p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
                  {project.name}
                </h1>
                <Badge
                  variant={STATUS_VARIANT[status]}
                  className="inline-flex items-center gap-1.5"
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[status]}`}
                    aria-hidden
                  />
                  {PROJECT_STATUS_LABELS[status]}
                </Badge>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {projectTypeLabel(project.type) || "Project"}
                <span className="mx-2 text-border">|</span>
                <span className="font-mono">{project.project_code ?? "—"}</span>
              </p>
            </div>
            {canManage && (
              <div className="flex shrink-0 items-center gap-2">
                <ProjectFormDialog mode="edit" project={project} />
                <DeleteProjectButton projectId={project.id} />
              </div>
            )}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border lg:grid-cols-4">
            <MetaItem icon={MapPin} label="Location" value={project.location} />
            <MetaItem icon={User} label="Client" value={project.client_name} />
            <MetaItem
              icon={Calendar}
              label="Start Date"
              value={formatDate(project.start_date)}
            />
            <MetaItem
              icon={Building2}
              label="Type"
              value={projectTypeLabel(project.type)}
            />
          </div>
        </CardContent>
      </Card>

      {/* ---- Tabs ---- */}
      <ProjectTabs
        tabs={[
          { key: "overview", label: "Overview", content: overviewPanel },
          {
            key: "team",
            label: "Team",
            count: members.length,
            content: teamPanel,
          },
          {
            key: "boqs",
            label: "BOQs",
            count: boqs.length,
            content: boqsPanel,
          },
        ]}
      />
    </div>
  );
}
