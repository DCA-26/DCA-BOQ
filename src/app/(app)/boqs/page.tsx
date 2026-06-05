import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatINR } from "@/lib/format";
import {
  BOQ_STATUS_LABELS,
  type BoqStatus,
} from "@/lib/validations/boq";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { BoqCreateDialog } from "@/components/boqs/boq-create-dialog";

export const metadata = { title: "BOQs — DCA ERP" };

type BadgeVariant = "default" | "secondary" | "success" | "muted" | "destructive";

const BOQ_STATUS_VARIANT: Record<BoqStatus, BadgeVariant> = {
  draft: "muted",
  internal_review: "secondary",
  client_dispatched: "default",
  revision_required: "destructive",
  finalized: "success",
};

type BoqRow = {
  id: string;
  boq_number: string | null;
  title: string;
  status: BoqStatus;
  grand_total: number;
  updated_at: string;
  project: { name: string; project_code: string | null } | null;
};

// Client-facing status labels (CLAUDE.md §9 clean portal). Internal labels read
// from the team's point of view; clients see their own.
const CLIENT_STATUS_LABELS: Partial<Record<BoqStatus, string>> = {
  client_dispatched: "Awaiting your review",
  revision_required: "Changes requested",
  finalized: "Approved",
};

// BOQ list. Internal staff see RLS-scoped rows (Admin = all, Sr = owned
// projects, Jr = assigned projects). Clients see their own dispatched BOQs in a
// clean, read-only portal list (RLS only returns dispatched/revision/finalized
// rows matched on their email).
export default async function BoqsPage() {
  const { profile } = await requireRole([
    "admin",
    "sr_architect",
    "jr_architect",
    "client",
  ]);

  const supabase = createClient();

  const { data, error } = await supabase
    .from("boqs")
    .select(
      "id, boq_number, title, status, grand_total, updated_at, project:projects!project_id(name, project_code)",
    )
    .order("updated_at", { ascending: false });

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
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {boqs.map((b) => (
              <Link key={b.id} href={`/boqs/${b.id}`} className="group">
                <Card className="h-full transition-colors group-hover:border-foreground/30">
                  <CardHeader>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <CardTitle className="truncate text-base">
                          {b.title}
                        </CardTitle>
                        <CardDescription className="font-mono text-xs">
                          {b.boq_number ?? "—"}
                        </CardDescription>
                      </div>
                      <Badge
                        variant={
                          b.status === "finalized"
                            ? "success"
                            : b.status === "revision_required"
                              ? "secondary"
                              : "default"
                        }
                      >
                        {CLIENT_STATUS_LABELS[b.status] ??
                          BOQ_STATUS_LABELS[b.status]}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-1 text-sm text-muted-foreground">
                    <div className="truncate">{b.project?.name ?? "—"}</div>
                    <div className="font-medium text-foreground">
                      {formatINR(b.grand_total)}
                    </div>
                    <div className="text-xs">
                      Updated {formatDate(b.updated_at)}
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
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
            Bills of Quantities across your projects.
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
            No BOQs yet. Click “New BOQ” to start your first one.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {boqs.map((b) => (
            <Link key={b.id} href={`/boqs/${b.id}`} className="group">
              <Card className="h-full transition-colors group-hover:border-foreground/30">
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <CardTitle className="truncate text-base">
                        {b.title}
                      </CardTitle>
                      <CardDescription className="font-mono text-xs">
                        {b.boq_number ?? "—"}
                      </CardDescription>
                    </div>
                    <Badge variant={BOQ_STATUS_VARIANT[b.status]}>
                      {BOQ_STATUS_LABELS[b.status]}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-1 text-sm text-muted-foreground">
                  <div className="truncate">
                    {b.project?.name ?? "—"}
                  </div>
                  <div className="font-medium text-foreground">
                    {formatINR(b.grand_total)}
                  </div>
                  <div className="text-xs">
                    Updated {formatDate(b.updated_at)}
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
