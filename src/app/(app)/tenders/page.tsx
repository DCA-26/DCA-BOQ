import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { TenderCreateDialog } from "@/components/tenders/tender-create-dialog";
import {
  TendersBrowser,
  type TenderRow,
} from "@/components/tenders/tenders-browser";

export const metadata = { title: "Tenders — DCA ERP" };

const TENDER_SELECT =
  "id, tender_number, title, status, submission_deadline, updated_at, project:projects!project_id(name), boq:boqs!boq_id(title, boq_number)";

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
      .select(TENDER_SELECT)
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
          <TendersBrowser tenders={tenders} />
        )}
      </div>
    );
  }

  // ---- Internal ----
  const { data, error } = await supabase
    .from("tenders")
    .select(TENDER_SELECT)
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
        <TendersBrowser tenders={tenders} />
      )}
    </div>
  );
}
