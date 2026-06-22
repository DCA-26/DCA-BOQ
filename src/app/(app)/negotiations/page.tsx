import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";
import {
  TENDER_STATUS_LABELS,
  type TenderStatus,
} from "@/lib/validations/tender";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";

export const metadata = { title: "Negotiations — DCA ERP" };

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
  updated_at: string;
  project: { id: string; name: string; project_code: string | null } | null;
};

// Negotiations workspace index — Admin + Sr. Architect only. Lists every active
// (non-draft, non-cancelled) tender grouped by project; opening one drops into
// the per-tender negotiation editor. RLS scopes the tenders to the caller's
// projects; the page role-gates as the explicit boundary.
export default async function NegotiationsPage() {
  await requireRole(["admin", "sr_architect"]);

  const supabase = createClient();

  // "All non-draft tenders" with live bids to negotiate — cancelled tenders are
  // excluded since they have no live bid to work.
  const { data } = await supabase
    .from("tenders")
    .select(
      "id, tender_number, title, status, updated_at, project:projects!project_id(id, name, project_code)",
    )
    .in("status", ["published", "under_evaluation", "awarded"])
    .order("updated_at", { ascending: false });
  const tenders = (data as unknown as TenderRow[] | null) ?? [];

  const tenderIds = tenders.map((t) => t.id);

  // Submitted-bid counts (a tender with no submitted bid can't be negotiated yet)
  // and existing negotiation status, both keyed by tender.
  const submittedByTender = new Map<string, number>();
  const negStatusByTender = new Map<string, "draft" | "finalized">();
  if (tenderIds.length > 0) {
    const [{ data: bidRows }, { data: negRows }] = await Promise.all([
      supabase
        .from("vendor_bids")
        .select("tender_id, status")
        .in("tender_id", tenderIds)
        .eq("status", "submitted"),
      supabase
        .from("tender_negotiations")
        .select("tender_id, status")
        .in("tender_id", tenderIds),
    ]);
    for (const b of (bidRows as { tender_id: string }[] | null) ?? []) {
      submittedByTender.set(b.tender_id, (submittedByTender.get(b.tender_id) ?? 0) + 1);
    }
    for (const n of (negRows as { tender_id: string; status: string }[] | null) ?? []) {
      // If any negotiation on the tender is finalized, surface that.
      const prev = negStatusByTender.get(n.tender_id);
      if (n.status === "finalized" || !prev) {
        negStatusByTender.set(n.tender_id, n.status as "draft" | "finalized");
      }
    }
  }

  // Group by project, preserving the updated_at order within each group.
  const groups = new Map<
    string,
    { name: string; code: string | null; tenders: TenderRow[] }
  >();
  for (const t of tenders) {
    const key = t.project?.id ?? "—";
    const g =
      groups.get(key) ??
      {
        name: t.project?.name ?? "Unassigned project",
        code: t.project?.project_code ?? null,
        tenders: [] as TenderRow[],
      };
    g.tenders.push(t);
    groups.set(key, g);
  }
  const grouped = [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Negotiations</h1>
        <p className="text-muted-foreground">
          Negotiate submitted bids down — by item or with an overall discount.
          Grouped by project.
        </p>
      </div>

      {grouped.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            No tenders to negotiate yet. Tenders appear here once they&apos;re
            published.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-8">
          {grouped.map((group) => (
            <section key={group.name} className="space-y-3">
              <div className="flex items-baseline gap-2">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  {group.name}
                </h2>
                {group.code && (
                  <span className="font-mono text-xs text-muted-foreground">
                    {group.code}
                  </span>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {group.tenders.map((t) => {
                  const submitted = submittedByTender.get(t.id) ?? 0;
                  const negStatus = negStatusByTender.get(t.id);
                  return (
                    <Link key={t.id} href={`/negotiations/${t.id}`} className="group">
                      <Card className="h-full transition-colors group-hover:border-primary/50">
                        <CardContent className="space-y-3 py-4">
                          <div className="flex items-start justify-between gap-2">
                            <span className="min-w-0 font-medium leading-tight">
                              {t.title}
                            </span>
                            <Badge variant={STATUS_VARIANT[t.status]}>
                              {TENDER_STATUS_LABELS[t.status]}
                            </Badge>
                          </div>
                          <p className="font-mono text-xs text-muted-foreground">
                            {t.tender_number ?? "—"}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="text-muted-foreground">
                              {submitted} submitted bid{submitted === 1 ? "" : "s"}
                            </span>
                            {negStatus === "finalized" ? (
                              <Badge variant="success">Negotiation finalized</Badge>
                            ) : negStatus === "draft" ? (
                              <Badge variant="secondary">Negotiation in progress</Badge>
                            ) : null}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Updated {formatDate(t.updated_at)}
                          </p>
                        </CardContent>
                      </Card>
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
