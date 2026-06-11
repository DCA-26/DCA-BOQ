import Link from "next/link";
import { Megaphone, Send, Trophy } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";
import {
  TENDER_STATUS_LABELS,
  type TenderStatus,
} from "@/lib/validations/tender";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { StatCard, EmptyHint, countdown } from "./ui";

// =============================================================================
// Contractor dashboard (CLAUDE.md §9): invited tenders with deadline countdowns
// and per-tender bid status (plus award outcome from Step 14). RLS scopes
// tenders to ones they're invited to and vendor_bids to their own. NEVER any
// rates/totals here — only their own bid's status.
// =============================================================================

type TenderRow = {
  id: string;
  tender_number: string | null;
  title: string;
  status: TenderStatus;
  submission_deadline: string | null;
  awarded_bid_id: string | null;
  project: { name: string } | null;
};

type BidRow = { id: string; tender_id: string; status: string };

export async function ContractorDashboard({ userId }: { userId: string }) {
  const supabase = createClient();

  const [{ data: tenderRows }, { data: bidRows }] = await Promise.all([
    supabase
      .from("tenders")
      .select(
        "id, tender_number, title, status, submission_deadline, awarded_bid_id, project:projects!project_id(name)",
      )
      .in("status", ["published", "under_evaluation", "awarded"])
      .order("submission_deadline", { ascending: true }),
    supabase.from("vendor_bids").select("id, tender_id, status"),
  ]);

  const tenders = (tenderRows as unknown as TenderRow[] | null) ?? [];
  const bids = (bidRows as BidRow[] | null) ?? [];
  const bidByTender = new Map(bids.map((b) => [b.tender_id, b]));

  let openCount = 0;
  let submittedCount = 0;
  let wonCount = 0;
  for (const t of tenders) {
    const bid = bidByTender.get(t.id);
    const future =
      !!t.submission_deadline &&
      new Date(t.submission_deadline).getTime() > Date.now();
    if (t.status === "published" && future && bid?.status !== "submitted") {
      openCount += 1;
    }
    if (bid?.status === "submitted") submittedCount += 1;
    if (t.status === "awarded" && bid && t.awarded_bid_id === bid.id) {
      wonCount += 1;
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:gap-4">
        <StatCard
          label="Open to bid"
          value={openCount}
          hint={openCount > 0 ? "Deadlines approaching" : "No open invitations"}
          icon={Megaphone}
          tone={openCount > 0 ? "warning" : "neutral"}
          emphasizeValue={openCount > 0}
        />
        <StatCard
          label="Bids submitted"
          value={submittedCount}
          hint="Locked until evaluation"
          icon={Send}
          tone="info"
        />
        <StatCard
          label="Awarded to you"
          value={wonCount}
          hint={wonCount > 0 ? "Congratulations!" : "Results appear here"}
          icon={Trophy}
          tone="success"
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Your tenders</CardTitle>
          <CardDescription>
            Tenders you&apos;ve been invited to, with deadlines and your bid
            status.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {tenders.length === 0 ? (
            <EmptyHint>
              No tenders yet. You&apos;ll see invitations here.
            </EmptyHint>
          ) : (
            <ul className="space-y-2">
              {tenders.map((t) => {
                const bid = bidByTender.get(t.id);
                const c = countdown(t.submission_deadline);

                // Bid-status chip.
                let bidBadge: React.ReactNode;
                if (t.status === "awarded") {
                  bidBadge =
                    bid && t.awarded_bid_id === bid.id ? (
                      <Badge variant="success">You won</Badge>
                    ) : (
                      <Badge variant="muted">Awarded to another</Badge>
                    );
                } else if (bid?.status === "submitted") {
                  bidBadge = <Badge variant="success">Bid submitted</Badge>;
                } else if (bid?.status === "draft") {
                  bidBadge = <Badge variant="secondary">Draft saved</Badge>;
                } else {
                  bidBadge = <Badge variant="muted">Not started</Badge>;
                }

                return (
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
                          {t.submission_deadline
                            ? ` · Due ${formatDate(t.submission_deadline)}`
                            : ""}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {t.status === "published" && !c.passed && (
                          <span
                            className={`text-xs font-medium ${
                              c.urgent ? "text-red-600" : "text-muted-foreground"
                            }`}
                          >
                            {c.label}
                          </span>
                        )}
                        {t.status !== "published" && (
                          <Badge variant="secondary">
                            {TENDER_STATUS_LABELS[t.status]}
                          </Badge>
                        )}
                        {bidBadge}
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
