import Link from "next/link";
import {
  FolderKanban,
  FileSpreadsheet,
  Gavel,
  Users,
  ClipboardCheck,
  Send,
  RotateCcw,
  IndianRupee,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatINR } from "@/lib/format";
import { BOQ_STATUS_LABELS, type BoqStatus } from "@/lib/validations/boq";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { StatCard, DonutChart, EmptyHint, type DonutSegment } from "./ui";

// =============================================================================
// Admin dashboard (CLAUDE.md §9): project stats, BOQ status breakdown, tender
// pipeline, action-needed KPIs and recent activity. Admin RLS sees the whole
// system, so these are global counts. (User management lives in the sidebar
// "Users" entry — not duplicated here.)
// =============================================================================

type TenderStatus =
  | "draft"
  | "published"
  | "under_evaluation"
  | "awarded"
  | "cancelled";

const TENDER_LABELS: Record<TenderStatus, string> = {
  draft: "Draft",
  published: "Published",
  under_evaluation: "Under evaluation",
  awarded: "Awarded",
  cancelled: "Cancelled",
};

// Donut arc + legend colours (hex so they apply to SVG strokes and inline dots).
const TENDER_COLOR: Record<TenderStatus, string> = {
  draft: "#cbd5e1", // slate-300
  published: "#60a5fa", // blue-400
  under_evaluation: "#fbbf24", // amber-400
  awarded: "#10b981", // emerald-500
  cancelled: "#f87171", // red-400
};

const BOQ_COLOR: Record<BoqStatus, string> = {
  draft: "#cbd5e1", // slate-300
  pending_sr_review: "#f87171", // red-400
  revision_required: "#fb923c", // orange-400
  sr_approved: "#a78bfa", // violet-400
  client_review: "#fbbf24", // amber-400
  client_revision: "#fb7185", // rose-400
  client_approved: "#10b981", // emerald-500
};

const BOQ_BADGE: Record<BoqStatus, "default" | "secondary" | "success" | "muted" | "destructive"> = {
  draft: "muted",
  pending_sr_review: "destructive",
  revision_required: "destructive",
  sr_approved: "default",
  client_review: "default",
  client_revision: "destructive",
  client_approved: "success",
};

export async function AdminDashboard() {
  const supabase = createClient();

  const [
    { count: projectCount },
    { count: activeProjects },
    { count: userCount },
    { count: activeUsers },
    { data: tenderRows },
    { count: bidsSubmitted },
    { data: boqStatusRows },
    { data: recentRows },
  ] = await Promise.all([
    supabase.from("projects").select("id", { count: "exact", head: true }),
    supabase
      .from("projects")
      .select("id", { count: "exact", head: true })
      .eq("status", "active"),
    supabase.from("profiles").select("id", { count: "exact", head: true }),
    supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("is_active", true),
    supabase.from("tenders").select("status"),
    supabase
      .from("vendor_bids")
      .select("id", { count: "exact", head: true })
      .eq("status", "submitted"),
    supabase.from("boqs").select("status, grand_total"),
    supabase
      .from("boqs")
      .select("id, boq_number, title, status, updated_at")
      .order("updated_at", { ascending: false })
      .limit(6),
  ]);

  // Tender pipeline breakdown.
  const tenderCounts: Record<TenderStatus, number> = {
    draft: 0,
    published: 0,
    under_evaluation: 0,
    awarded: 0,
    cancelled: 0,
  };
  for (const t of (tenderRows as { status: TenderStatus }[] | null) ?? []) {
    if (t.status in tenderCounts) tenderCounts[t.status] += 1;
  }
  const tenderTotal = Object.values(tenderCounts).reduce((a, b) => a + b, 0);
  const tenderSegments: DonutSegment[] = (
    Object.keys(tenderCounts) as TenderStatus[]
  ).map((s) => ({
    label: TENDER_LABELS[s],
    count: tenderCounts[s],
    color: TENDER_COLOR[s],
  }));

  const statusCounts: Record<BoqStatus, number> = {
    draft: 0,
    pending_sr_review: 0,
    revision_required: 0,
    sr_approved: 0,
    client_review: 0,
    client_revision: 0,
    client_approved: 0,
  };
  let approvedValue = 0;
  for (const r of (boqStatusRows as
    | { status: BoqStatus; grand_total: number }[]
    | null) ?? []) {
    if (r.status in statusCounts) statusCounts[r.status] += 1;
    if (r.status === "client_approved") approvedValue += r.grand_total ?? 0;
  }
  const boqTotal = Object.values(statusCounts).reduce((a, b) => a + b, 0);

  // Action-needed roll-ups for the KPI strip.
  const pendingReview = statusCounts.pending_sr_review;
  const awaitingClient = statusCounts.client_review;
  const needsRevision =
    statusCounts.revision_required + statusCounts.client_revision;

  const segments: DonutSegment[] = (
    Object.keys(statusCounts) as BoqStatus[]
  ).map((s) => ({
    label: BOQ_STATUS_LABELS[s],
    count: statusCounts[s],
    color: BOQ_COLOR[s],
  }));

  const recent =
    (recentRows as
      | { id: string; boq_number: string | null; title: string; status: BoqStatus; updated_at: string }[]
      | null) ?? [];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <StatCard
          label="Projects"
          value={projectCount ?? 0}
          hint={`${activeProjects ?? 0} active`}
          href="/projects"
          icon={FolderKanban}
          tone="info"
        />
        <StatCard
          label="BOQs"
          value={boqTotal}
          hint={`${statusCounts.client_approved} approved · ${formatINR(approvedValue)}`}
          href="/boqs"
          icon={FileSpreadsheet}
          tone="primary"
        />
        <StatCard
          label="Tenders"
          value={tenderTotal}
          hint={`${tenderCounts.published} published · ${bidsSubmitted ?? 0} bids`}
          href="/tenders"
          icon={Gavel}
          tone="violet"
        />
        <StatCard
          label="Users"
          value={userCount ?? 0}
          hint={`${activeUsers ?? 0} active`}
          href="/users"
          icon={Users}
          tone="success"
        />
      </div>

      {/* Action-needed KPIs — what the org should act on right now. */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <StatCard
          label="Pending review"
          value={pendingReview}
          hint="Awaiting Sr. Architect"
          href="/boqs?status=pending_sr_review"
          icon={ClipboardCheck}
          tone="warning"
          emphasizeValue
        />
        <StatCard
          label="Awaiting client"
          value={awaitingClient}
          hint="Dispatched, not yet decided"
          href="/boqs?status=client_review"
          icon={Send}
          tone="info"
          emphasizeValue
        />
        <StatCard
          label="Needs revision"
          value={needsRevision}
          hint="Sr. or client returned"
          href="/boqs?status=revision_required"
          icon={RotateCcw}
          tone="danger"
          emphasizeValue
        />
        <StatCard
          label="Approved value"
          value={formatINR(approvedValue)}
          hint={`${statusCounts.client_approved} approved BOQ(s)`}
          icon={IndianRupee}
          tone="success"
          emphasizeValue
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">BOQs by status</CardTitle>
            <CardDescription>Across all projects.</CardDescription>
          </CardHeader>
          <CardContent>
            <DonutChart segments={segments} centerLabel="BOQs" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Tender pipeline</CardTitle>
            <CardDescription>
              {tenderTotal} tender(s) · {bidsSubmitted ?? 0} bid(s) submitted.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DonutChart segments={tenderSegments} centerLabel="Tenders" />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Recent activity</CardTitle>
          <CardDescription>Most recently updated BOQs.</CardDescription>
        </CardHeader>
        <CardContent>
          {recent.length === 0 ? (
            <EmptyHint>No BOQs yet.</EmptyHint>
          ) : (
            <ul className="divide-y">
              {recent.map((b) => (
                <li key={b.id}>
                  <Link
                    href={`/boqs/${b.id}`}
                    className="flex flex-wrap items-center justify-between gap-2 py-3 transition-colors hover:bg-accent/40"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium">{b.title}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        {b.boq_number ?? "—"} · {formatDate(b.updated_at)}
                      </div>
                    </div>
                    <Badge variant={BOQ_BADGE[b.status]}>
                      {BOQ_STATUS_LABELS[b.status]}
                    </Badge>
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
