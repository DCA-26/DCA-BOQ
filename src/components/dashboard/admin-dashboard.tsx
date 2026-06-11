import Link from "next/link";
import { FolderKanban, FileSpreadsheet, Gavel, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatINR } from "@/lib/format";
import { BOQ_STATUS_LABELS, type BoqStatus } from "@/lib/validations/boq";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { StatCard, StatusBar, EmptyHint, type BarSegment } from "./ui";

// =============================================================================
// Admin dashboard (CLAUDE.md §9): project stats, BOQ status breakdown, user
// count, recent activity, and the user-management entry. Admin RLS sees the
// whole system, so these are global counts.
// =============================================================================

const BOQ_BAR_CLASS: Record<BoqStatus, string> = {
  draft: "bg-slate-300",
  pending_sr_review: "bg-blue-400",
  revision_required: "bg-orange-400",
  sr_approved: "bg-violet-400",
  client_review: "bg-amber-400",
  client_revision: "bg-red-400",
  client_approved: "bg-emerald-500",
};

const BOQ_BADGE: Record<BoqStatus, "default" | "secondary" | "success" | "muted" | "destructive"> = {
  draft: "muted",
  pending_sr_review: "secondary",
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
    { count: tenderCount },
    { count: publishedTenders },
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
    supabase.from("tenders").select("id", { count: "exact", head: true }),
    supabase
      .from("tenders")
      .select("id", { count: "exact", head: true })
      .eq("status", "published"),
    supabase.from("boqs").select("status, grand_total"),
    supabase
      .from("boqs")
      .select("id, boq_number, title, status, updated_at")
      .order("updated_at", { ascending: false })
      .limit(6),
  ]);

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

  const segments: BarSegment[] = (Object.keys(statusCounts) as BoqStatus[]).map(
    (s) => ({
      label: BOQ_STATUS_LABELS[s],
      count: statusCounts[s],
      className: BOQ_BAR_CLASS[s],
    }),
  );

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
          value={tenderCount ?? 0}
          hint={`${publishedTenders ?? 0} published`}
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

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">BOQs by status</CardTitle>
            <CardDescription>Across all projects.</CardDescription>
          </CardHeader>
          <CardContent>
            <StatusBar segments={segments} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="text-lg">User management</CardTitle>
              <CardDescription>Create and manage all accounts.</CardDescription>
            </div>
            <Link href="/users">
              <Button size="sm">Manage users</Button>
            </Link>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              {userCount ?? 0} account(s), {activeUsers ?? 0} active. Admins create
              every account; Senior Architects assign existing people to projects.
            </p>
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
