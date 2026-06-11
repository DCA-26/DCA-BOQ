import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ProjectFormDialog } from "@/components/projects/project-form-dialog";
import {
  ProjectsBrowser,
  type ProjectRow,
} from "@/components/projects/projects-browser";

export const metadata = { title: "Projects — DCA ERP" };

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

      {!error && (
        <ProjectsBrowser projects={projects} canCreate={canCreate} />
      )}
    </div>
  );
}
