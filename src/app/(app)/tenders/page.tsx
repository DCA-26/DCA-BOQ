import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";
import {
  TENDER_STATUS_LABELS,
  type TenderStatus,
} from "@/lib/validations/tender";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { TenderCreateDialog } from "@/components/tenders/tender-create-dialog";

export const metadata = { title: "Tenders — DCA ERP" };

type BadgeVariant = "default" | "secondary" | "success" | "muted" | "destructive";
const STATUS_VARIANT: Record<TenderStatus, BadgeVariant> = {
  draft: "muted",
  published: "default",
  under_evaluation: "secondary",
  awarded: "success",
  cancelled: "destructive",
};

type TenderRow = {
  id: string;
  tender_number: string | null;
  title: string;
  status: TenderStatus;
  submission_deadline: string | null;
  updated_at: string;
  project: { name: string } | null;
};

function TenderCard({ t }: { t: TenderRow }) {
  return (
    <Link href={`/tenders/${t.id}`} className="group">
      <Card className="h-full transition-colors group-hover:border-foreground/30">
        <CardHeader>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <CardTitle className="truncate text-base">{t.title}</CardTitle>
              <CardDescription className="font-mono text-xs">
                {t.tender_number ?? "—"}
              </CardDescription>
            </div>
            <Badge variant={STATUS_VARIANT[t.status]}>
              {TENDER_STATUS_LABELS[t.status]}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-1 text-sm text-muted-foreground">
          <div className="truncate">{t.project?.name ?? "—"}</div>
          <div className="text-xs">
            {t.submission_deadline
              ? `Deadline ${formatDate(t.submission_deadline)}`
              : `Updated ${formatDate(t.updated_at)}`}
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}

// Tenders. Internal staff see RLS-scoped tenders for their projects + can raise
// new ones. Contractors see only the tenders they've been invited to (published
// onwards) — a clean read-only list; the bid form arrives in Step 11.
export default async function TendersPage() {
  const { profile } = await requireRole([
    "admin",
    "sr_architect",
    "jr_architect",
    "contractor",
  ]);

  const supabase = createClient();

  if (profile.role === "contractor") {
    const { data, error } = await supabase
      .from("tenders")
      .select(
        "id, tender_number, title, status, submission_deadline, updated_at, project:projects!project_id(name)",
      )
      .in("status", ["published", "under_evaluation", "awarded"])
      .order("submission_deadline", { ascending: true });
    const tenders = (data as TenderRow[] | null) ?? [];

    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Tenders</h1>
          <p className="text-muted-foreground">
            Tenders you&apos;ve been invited to bid on.
          </p>
        </div>
        {error && (
          <Alert variant="destructive">
            <AlertDescription>
              Couldn&apos;t load tenders. Please refresh the page.
            </AlertDescription>
          </Alert>
        )}
        {tenders.length === 0 && !error ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              No invitations yet. Tenders you&apos;re invited to will appear here.
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {tenders.map((t) => (
              <TenderCard key={t.id} t={t} />
            ))}
          </div>
        )}
      </div>
    );
  }

  // ---- Internal ----
  const { data, error } = await supabase
    .from("tenders")
    .select(
      "id, tender_number, title, status, submission_deadline, updated_at, project:projects!project_id(name)",
    )
    .order("updated_at", { ascending: false });
  const tenders = (data as TenderRow[] | null) ?? [];

  // Client-approved BOQs the user can raise a tender from (RLS-scoped).
  const { data: boqData } = await supabase
    .from("boqs")
    .select("id, title, boq_number, project:projects!project_id(name)")
    .eq("status", "client_approved")
    .order("updated_at", { ascending: false });
  const finalizedBoqs = (
    (boqData as
      | { id: string; title: string; boq_number: string | null; project: { name: string } | null }[]
      | null) ?? []
  ).map((b) => ({
    id: b.id,
    title: b.title,
    boq_number: b.boq_number,
    project_name: b.project?.name ?? null,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Tenders</h1>
          <p className="text-muted-foreground">
            Raise tenders from client-approved BOQs and manage bidding.
          </p>
        </div>
        <TenderCreateDialog boqs={finalizedBoqs} />
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>
            Couldn&apos;t load tenders. Please refresh the page.
          </AlertDescription>
        </Alert>
      )}

      {tenders.length === 0 && !error ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            No tenders yet. Click “New tender” to raise one from a client-approved BOQ.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tenders.map((t) => (
            <TenderCard key={t.id} t={t} />
          ))}
        </div>
      )}
    </div>
  );
}
