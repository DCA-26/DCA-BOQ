import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatINR } from "@/lib/format";
import {
  PROJECT_STATUS_LABELS,
  type ProjectStatus,
} from "@/lib/validations/project";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ProjectFormDialog } from "@/components/projects/project-form-dialog";

export const metadata = { title: "Projects — DCA ERP" };

// Status → badge variant.
const STATUS_VARIANT: Record<
  ProjectStatus,
  "success" | "secondary" | "muted"
> = {
  active: "success",
  on_hold: "secondary",
  completed: "secondary",
  archived: "muted",
};

type ProjectRow = {
  id: string;
  project_code: string | null;
  name: string;
  location: string | null;
  type: string | null;
  status: ProjectStatus;
  client_name: string | null;
  budget_estimate: number | null;
  start_date: string | null;
  end_date: string | null;
  owner: { full_name: string } | null;
};

// Projects list. Visible to internal staff; rows are RLS-scoped (Admin = all,
// Sr = owned, Jr = assigned via project_team). Create = Admin + Sr.
export default async function ProjectsPage() {
  const { profile } = await requireRole([
    "admin",
    "sr_architect",
    "jr_architect",
  ]);
  const canCreate = profile.role === "admin" || profile.role === "sr_architect";

  const supabase = createClient();

  const { data, error } = await supabase
    .from("projects")
    .select(
      "id, project_code, name, location, type, status, client_name, budget_estimate, start_date, end_date, owner:profiles!sr_architect_id(full_name)",
    )
    .order("created_at", { ascending: false });

  const projects = (data as ProjectRow[] | null) ?? [];

  // Admins choose a project owner on create; fetch the active Sr. Architects.
  let srArchitects: { id: string; full_name: string }[] = [];
  if (profile.role === "admin") {
    const { data: srs } = await supabase
      .from("profiles")
      .select("id, full_name")
      .eq("role", "sr_architect")
      .eq("is_active", true)
      .order("full_name", { ascending: true });
    srArchitects = srs ?? [];
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Projects</h1>
          <p className="text-muted-foreground">
            {profile.role === "jr_architect"
              ? "Projects you're assigned to."
              : "Projects you own or oversee."}
          </p>
        </div>
        {canCreate && (
          <ProjectFormDialog
            mode="create"
            canChooseOwner={profile.role === "admin"}
            srArchitects={srArchitects}
          />
        )}
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>
            Couldn&apos;t load projects. Please refresh the page.
          </AlertDescription>
        </Alert>
      )}

      {projects.length === 0 && !error ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            {canCreate
              ? "No projects yet. Click “New project” to create your first one."
              : "You haven't been assigned to any projects yet."}
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <Link key={p.id} href={`/projects/${p.id}`} className="group">
              <Card className="h-full transition-colors group-hover:border-foreground/30">
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <CardTitle className="truncate text-base">
                        {p.name}
                      </CardTitle>
                      <CardDescription className="font-mono text-xs">
                        {p.project_code ?? "—"}
                      </CardDescription>
                    </div>
                    <Badge variant={STATUS_VARIANT[p.status]}>
                      {PROJECT_STATUS_LABELS[p.status]}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-1 text-sm text-muted-foreground">
                  {(p.type || p.location) && (
                    <div>
                      {[p.type, p.location].filter(Boolean).join(" · ")}
                    </div>
                  )}
                  {p.client_name && <div>Client: {p.client_name}</div>}
                  <div>Owner: {p.owner?.full_name ?? "—"}</div>
                  {p.budget_estimate != null && (
                    <div>Budget: {formatINR(p.budget_estimate)}</div>
                  )}
                  {(p.start_date || p.end_date) && (
                    <div>
                      {formatDate(p.start_date)} → {formatDate(p.end_date)}
                    </div>
                  )}
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
