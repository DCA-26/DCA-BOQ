import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatINR } from "@/lib/format";
import {
  TENDER_STATUS_LABELS,
  type TenderStatus,
} from "@/lib/validations/tender";
import { buildComparisonMatrix } from "@/lib/comparison";
import { rankBidsForAward } from "@/lib/award";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ComparisonMatrixTable } from "@/components/tenders/comparison-matrix";
import { AwardPanel } from "@/components/tenders/award-panel";
import { loadMatrixData, loadFinalizedNegotiations } from "./load";

// =============================================================================
// Comparison Matrix page (Step 13, CLAUDE.md §12). Sr/Admin ONLY (§4(4)) — Jr,
// contractors and clients can't reach it. RLS reinforces this: jr has no
// vendor_bids policy, a contractor sees only their own bid. The role guard below
// is the explicit boundary; the matrix model is built by the shared pure builder.
// =============================================================================

export default async function ComparisonMatrixPage({
  params,
}: {
  params: { id: string };
}) {
  await requireRole(["admin", "sr_architect"]);

  const supabase = createClient();
  const loaded = await loadMatrixData(supabase, params.id);
  if (!loaded) notFound();

  const { tender, items, bids, rates } = loaded;
  const status = tender.status as TenderStatus;
  const matrix = buildComparisonMatrix({ items, bids, rates });

  // Award ranks by EFFECTIVE total: a bid with a finalized negotiation uses its
  // negotiated total, otherwise its submitted amount (CLAUDE.md §11). This can
  // differ from the matrix's raw-bid L1 — the matrix compares the bids as
  // submitted, the award reflects where negotiation has finished.
  const finalized = await loadFinalizedNegotiations(supabase, params.id);
  const awardRanking = rankBidsForAward(
    matrix.contractors.map((c) => ({ ...c, id: c.bidId })),
    finalized,
  );

  const hasBids = bids.length > 0;

  // Awarding opens only once every bid is in (deadline passed). Computed on the
  // server to avoid client clock skew; the award action re-checks regardless.
  const deadlinePassed =
    !!tender.submission_deadline &&
    new Date(tender.submission_deadline).getTime() <= Date.now();

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/tenders/${tender.id}`}
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          ← Back to tender
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-bold tracking-tight">Comparison matrix</h1>
        <Badge variant="secondary">{TENDER_STATUS_LABELS[status]}</Badge>
      </div>
      <p className="text-sm text-muted-foreground">
        <span className="font-mono">{tender.tender_number ?? "—"}</span>
        {tender.project_name ? ` · ${tender.project_name}` : ""} · {tender.title}
      </p>

      {hasBids && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-muted/40 px-4 py-3">
          <div className="text-sm">
            <span className="text-muted-foreground">Lowest bid (L1): </span>
            <span className="font-semibold">
              {matrix.l1Total != null ? formatINR(matrix.l1Total) : "—"}
            </span>
            <span className="text-muted-foreground">
              {" "}
              · {bids.length} submitted bid{bids.length === 1 ? "" : "s"}
            </span>
          </div>
          <div className="flex gap-2">
            <a
              href={`/api/tenders/${tender.id}/matrix/export?format=xlsx`}
              target="_blank"
              rel="noreferrer"
            >
              <Button variant="outline" size="sm">
                Export Excel
              </Button>
            </a>
            <a
              href={`/api/tenders/${tender.id}/matrix/export?format=pdf`}
              target="_blank"
              rel="noreferrer"
            >
              <Button variant="outline" size="sm">
                Export PDF
              </Button>
            </a>
          </div>
        </div>
      )}

      <ComparisonMatrixTable matrix={matrix} />

      <AwardPanel
        tenderId={tender.id}
        status={status}
        deadlinePassed={deadlinePassed}
        awardedBidId={tender.awarded_bid_id}
        contractors={awardRanking.bids.map((c) => ({
          bidId: c.bidId,
          contractorId: c.contractorId,
          name: c.name,
          company: c.company,
          total: c.effectiveTotal,
          submittedTotal: c.total,
          negotiated: c.negotiated,
          isL1: c.isL1,
          isTie: c.isTie,
        }))}
      />
    </div>
  );
}
