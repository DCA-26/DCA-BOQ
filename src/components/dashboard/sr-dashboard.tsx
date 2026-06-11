import Link from "next/link";
import { FolderKanban, FileClock, IndianRupee, Scale } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatINR } from "@/lib/format";
import {
  TENDER_STATUS_LABELS,
  type TenderStatus,
} from "@/lib/validations/tender";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { StatCard, EmptyHint } from "./ui";

// =============================================================================
// Senior Architect dashboard (CLAUDE.md §9): action cards for BOQs pending
// review and tenders awaiting evaluation. RLS scopes everything to the Sr's own
// projects (has_boq_access / has_tender_access).
// =============================================================================

type BoqRow = {
  id: string;
  boq_number: string | null;
  title: string;
  grand_total: number;
  updated_at: string;
  project: { name: string } | null;
};

type TenderRow = {
  id: string;
  tender_number: string | null;
  title: string;
  status: TenderStatus;
  submission_deadline: string | null;
  project: { name: string } | null;
};

export async function SrDashboard() {
  const supabase = createClient();

  const [{ count: projectCount }, { data: pendingRows }, { data: tenderRows }] =
    await Promise.all([
      supabase.from("projects").select("id", { count: "exact", head: true }),
      supabase
        .from("boqs")
        .select(
          "id, boq_number, title, grand_total, updated_at, project:projects!project_id(name)",
        )
        .eq("status", "pending_sr_review")
        .order("updated_at", { ascending: false }),
      supabase
        .from("tenders")
        .select(
          "id, tender_number, title, status, submission_deadline, project:projects!project_id(name)",
        )
        .in("status", ["published", "under_evaluation"])
        .order("submission_deadline", { ascending: true }),
    ]);

  const pending = (pendingRows as unknown as BoqRow[] | null) ?? [];
  const tenders = (tenderRows as unknown as TenderRow[] | null) ?? [];

  // "Awaiting evaluation" = under evaluation, or published past its deadline.
  const awaiting = tenders.filter(
    (t) =>
      t.status === "under_evaluation" ||
      (!!t.submission_deadline &&
        new Date(t.submission_deadline).getTime() <= Date.now()),
  );

  // Combined value of everything sitting in the review queue — what's at stake.
  const pendingValue = pending.reduce((s, b) => s + (b.grand_total ?? 0), 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <StatCard
          label="Projects"
          value={projectCount ?? 0}
          href="/projects"
          icon={FolderKanban}
          tone="info"
        />
        <StatCard
          label="Pending review"
          value={pending.length}
          hint={pending.length > 0 ? "Awaiting your action" : "Queue is clear"}
          icon={FileClock}
          tone={pending.length > 0 ? "warning" : "success"}
          emphasizeValue={pending.length > 0}
        />
        <StatCard
          label="Value in review"
          value={formatINR(pendingValue)}
          hint={`Across ${pending.length} BOQ${pending.length === 1 ? "" : "s"}`}
          icon={IndianRupee}
          tone="primary"
        />
        <StatCard
          label="Awaiting evaluation"
          value={awaiting.length}
          hint="Tenders ready to compare"
          icon={Scale}
          tone="violet"
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">BOQs pending your review</CardTitle>
          <CardDescription>
            Submitted by your team for internal review — approve to dispatch, or
            return for changes.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {pending.length === 0 ? (
            <EmptyHint>No BOQs are waiting for review.</EmptyHint>
          ) : (
            <ul className="space-y-2">
              {pending.map((b) => (
                <li key={b.id}>
                  <Link
                    href={`/boqs/${b.id}`}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3 transition-colors hover:bg-accent/40"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium">{b.title}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        {b.project?.name ? `${b.project.name} · ` : ""}
                        {b.boq_number ?? "—"} · {formatDate(b.updated_at)}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-semibold">
                        {formatINR(b.grand_total)}
                      </span>
                      <Button size="sm" variant="outline">
                        Review
                      </Button>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Tenders awaiting evaluation</CardTitle>
          <CardDescription>
            Bidding has closed or is under evaluation — open the comparison matrix
            to award L1.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {awaiting.length === 0 ? (
            <EmptyHint>No tenders are ready to evaluate.</EmptyHint>
          ) : (
            <ul className="space-y-2">
              {awaiting.map((t) => (
                <li key={t.id}>
                  <Link
                    href={`/tenders/${t.id}/matrix`}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3 transition-colors hover:bg-accent/40"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium">{t.title}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        {t.project?.name ? `${t.project.name} · ` : ""}
                        {t.tender_number ?? "—"}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="secondary">
                        {TENDER_STATUS_LABELS[t.status]}
                      </Badge>
                      <Button size="sm" variant="outline">
                        Compare &amp; award
                      </Button>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
