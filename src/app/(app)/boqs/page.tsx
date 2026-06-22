import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  BOQ_STATUS_LABELS,
  type BoqStatus,
  type BoqType,
} from "@/lib/validations/boq";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { BoqCreateDialog } from "@/components/boqs/boq-create-dialog";
import { BoqList } from "@/components/boqs/boq-list";

export const metadata = { title: "BOQs — DCA ERP" };

type BoqRow = {
  id: string;
  boq_number: string | null;
  title: string;
  boq_type: BoqType;
  status: BoqStatus;
  grand_total: number;
  updated_at: string;
  project: { name: string; project_code: string | null } | null;
};

// BOQ list. Internal staff see RLS-scoped rows (Admin = all, Sr = owned
// projects, Jr = assigned projects). Clients see their own dispatched BOQs in a
// clean, read-only portal list (RLS only returns client_review/client_revision/
// client_approved rows matched on their email).
export default async function BoqsPage({
  searchParams,
}: {
  searchParams?: { status?: string };
}) {
  const { userId, profile } = await requireRole([
    "admin",
    "sr_architect",
    "jr_architect",
    "client",
  ]);

  const supabase = createClient();

  // Optional status filter (used by dashboard KPI deep-links). Only honour a
  // value that's a real BOQ status; anything else is ignored (full list).
  const statusFilter =
    searchParams?.status && searchParams.status in BOQ_STATUS_LABELS
      ? (searchParams.status as BoqStatus)
      : null;

  let query = supabase
    .from("boqs")
    .select(
      "id, boq_number, title, boq_type, status, grand_total, updated_at, project:projects!project_id(name, project_code)",
    )
    .order("updated_at", { ascending: false });
  if (statusFilter) query = query.eq("status", statusFilter);
  if (profile.role === "jr_architect") query = query.eq("created_by", userId);

  const { data, error } = await query;

  const boqs = (data as BoqRow[] | null) ?? [];

  // ---- Client portal list ---------------------------------------------------
  if (profile.role === "client") {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Your BOQs</h1>
          <p className="text-muted-foreground">
            Bills of Quantities shared with you for review and approval.
          </p>
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>
              Couldn&apos;t load your BOQs. Please refresh the page.
            </AlertDescription>
          </Alert>
        )}

        {boqs.length === 0 && !error ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              Nothing to review yet. BOQs shared with you will appear here.
            </CardContent>
          </Card>
        ) : (
          <BoqList boqs={boqs} mode="client" />
        )}
      </div>
    );
  }

  // ---- Internal list --------------------------------------------------------
  // Projects the user can create a BOQ against (RLS-scoped).
  const { data: projectData } = await supabase
    .from("projects")
    .select("id, name, project_code")
    .order("name", { ascending: true });
  const projects = projectData ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">BOQs</h1>
          <p className="text-muted-foreground">
            {statusFilter ? (
              <>
                Filtered to{" "}
                <span className="font-medium text-foreground">
                  {BOQ_STATUS_LABELS[statusFilter]}
                </span>{" "}
                ·{" "}
                <a href="/boqs" className="underline hover:text-foreground">
                  Clear
                </a>
              </>
            ) : (
              "Bills of Quantities across your projects."
            )}
          </p>
        </div>
        <BoqCreateDialog projects={projects} />
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>
            Couldn&apos;t load BOQs. Please refresh the page.
          </AlertDescription>
        </Alert>
      )}

      {boqs.length === 0 && !error ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            {statusFilter
              ? `No BOQs in “${BOQ_STATUS_LABELS[statusFilter]}”.`
              : "No BOQs yet. Click “New BOQ” to start your first one."}
          </CardContent>
        </Card>
      ) : (
        <BoqList boqs={boqs} mode="internal" />
      )}
    </div>
  );
}
