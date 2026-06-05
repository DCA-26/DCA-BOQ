import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatINR } from "@/lib/format";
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
// Client dashboard (CLAUDE.md §9): a clean portal — the BOQs shared with them,
// grouped by what (if anything) needs their attention. No internal chrome. RLS
// scopes BOQs to client_email match on dispatched/revision/finalized only.
// =============================================================================

type ClientBoqStatus =
  | "client_dispatched"
  | "revision_required"
  | "finalized";

type BoqRow = {
  id: string;
  boq_number: string | null;
  title: string;
  status: ClientBoqStatus;
  grand_total: number;
  dispatch_date: string | null;
  project: { name: string } | null;
};

const STATUS_META: Record<
  ClientBoqStatus,
  { label: string; variant: "default" | "secondary" | "success" | "muted" | "destructive" }
> = {
  client_dispatched: { label: "Awaiting your review", variant: "default" },
  revision_required: { label: "Changes requested", variant: "secondary" },
  finalized: { label: "Approved", variant: "success" },
};

function BoqList({ rows }: { rows: BoqRow[] }) {
  return (
    <ul className="space-y-2">
      {rows.map((b) => {
        const meta = STATUS_META[b.status];
        const needsAction = b.status === "client_dispatched";
        return (
          <li key={b.id}>
            <Link
              href={`/boqs/${b.id}`}
              className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3 transition-colors hover:bg-accent/40"
            >
              <div className="min-w-0">
                <div className="truncate font-medium">{b.title}</div>
                <div className="truncate text-xs text-muted-foreground">
                  {b.project?.name ? `${b.project.name} · ` : ""}
                  {b.boq_number ?? "—"}
                  {b.dispatch_date ? ` · ${formatDate(b.dispatch_date)}` : ""}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm font-semibold">
                  {formatINR(b.grand_total)}
                </span>
                {needsAction ? (
                  <Button size="sm">Review</Button>
                ) : (
                  <Badge variant={meta.variant}>{meta.label}</Badge>
                )}
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export async function ClientDashboard() {
  const supabase = createClient();

  const { data: boqRows } = await supabase
    .from("boqs")
    .select(
      "id, boq_number, title, status, grand_total, dispatch_date, project:projects!project_id(name)",
    )
    .order("dispatch_date", { ascending: false });

  const boqs = (boqRows as unknown as BoqRow[] | null) ?? [];
  const awaiting = boqs.filter((b) => b.status === "client_dispatched");
  const others = boqs.filter((b) => b.status !== "client_dispatched");

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-3 gap-3">
        <StatCard label="Awaiting your review" value={awaiting.length} />
        <StatCard
          label="Approved"
          value={boqs.filter((b) => b.status === "finalized").length}
        />
        <StatCard
          label="Changes requested"
          value={boqs.filter((b) => b.status === "revision_required").length}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Awaiting your review</CardTitle>
          <CardDescription>
            Bills of Quantities shared with you to approve or request changes.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {awaiting.length === 0 ? (
            <EmptyHint>You&apos;re all caught up — nothing to review.</EmptyHint>
          ) : (
            <BoqList rows={awaiting} />
          )}
        </CardContent>
      </Card>

      {others.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">History</CardTitle>
            <CardDescription>
              BOQs you&apos;ve approved or asked to revise.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <BoqList rows={others} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
