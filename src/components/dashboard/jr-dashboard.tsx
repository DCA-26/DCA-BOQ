import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatINR } from "@/lib/format";
import { BOQ_STATUS_LABELS } from "@/lib/validations/boq";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { StatCard, EmptyHint } from "./ui";

// =============================================================================
// Junior Architect dashboard (CLAUDE.md §9): task cards — Drafts / Revision
// Required / Tenders Published. RLS scopes BOQs/tenders to the Jr's ASSIGNED
// projects; drafts + revision items are further scoped to the Jr's own work.
// =============================================================================

type BoqRow = {
  id: string;
  boq_number: string | null;
  title: string;
  status: "draft" | "revision_required";
  grand_total: number;
  updated_at: string;
  project: { name: string } | null;
};

type TenderRow = {
  id: string;
  tender_number: string | null;
  title: string;
  submission_deadline: string | null;
  project: { name: string } | null;
};

export async function JrDashboard({ userId }: { userId: string }) {
  const supabase = createClient();

  const [{ data: draftRows }, { data: revisionRows }, { data: tenderRows }] =
    await Promise.all([
      supabase
        .from("boqs")
        .select(
          "id, boq_number, title, status, grand_total, updated_at, project:projects!project_id(name)",
        )
        .eq("status", "draft")
        .eq("created_by", userId)
        .order("updated_at", { ascending: false }),
      supabase
        .from("boqs")
        .select(
          "id, boq_number, title, status, grand_total, updated_at, project:projects!project_id(name)",
        )
        .eq("status", "revision_required")
        .eq("created_by", userId)
        .order("updated_at", { ascending: false }),
      supabase
        .from("tenders")
        .select(
          "id, tender_number, title, submission_deadline, project:projects!project_id(name)",
        )
        .eq("status", "published")
        .order("submission_deadline", { ascending: true }),
    ]);

  const drafts = (draftRows as unknown as BoqRow[] | null) ?? [];
  const revisions = (revisionRows as unknown as BoqRow[] | null) ?? [];
  const tenders = (tenderRows as unknown as TenderRow[] | null) ?? [];

  const todo = [...revisions, ...drafts]; // revisions first — they're actionable

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-3 gap-3">
        <StatCard label="Drafts" value={drafts.length} />
        <StatCard label="Revision required" value={revisions.length} />
        <StatCard label="Tenders published" value={tenders.length} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Your BOQs</CardTitle>
          <CardDescription>
            Drafts to finish and BOQs the client asked you to revise.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {todo.length === 0 ? (
            <EmptyHint>
              Nothing in progress. Start a new BOQ from a project.
            </EmptyHint>
          ) : (
            <ul className="space-y-2">
              {todo.map((b) => (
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
                      <Badge
                        variant={
                          b.status === "revision_required" ? "destructive" : "muted"
                        }
                      >
                        {BOQ_STATUS_LABELS[b.status]}
                      </Badge>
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
          <CardTitle className="text-lg">Published tenders</CardTitle>
          <CardDescription>Tenders live on your projects.</CardDescription>
        </CardHeader>
        <CardContent>
          {tenders.length === 0 ? (
            <EmptyHint>No published tenders.</EmptyHint>
          ) : (
            <ul className="space-y-2">
              {tenders.map((t) => (
                <li key={t.id}>
                  <Link
                    href={`/tenders/${t.id}`}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3 transition-colors hover:bg-accent/40"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium">{t.title}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        {t.project?.name ? `${t.project.name} · ` : ""}
                        {t.tender_number ?? "—"}
                      </div>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {t.submission_deadline
                        ? `Due ${formatDate(t.submission_deadline)}`
                        : "—"}
                    </span>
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
