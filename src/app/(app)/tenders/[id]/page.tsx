import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatINR } from "@/lib/format";
import {
  TENDER_STATUS_LABELS,
  type TenderStatus,
} from "@/lib/validations/tender";
import type { Tender } from "@/types/database";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  TenderManager,
  type ManagerInvitation,
  type ContractorOption,
} from "@/components/tenders/tender-manager";
import { TenderViewedTracker } from "@/components/tenders/tender-viewed-tracker";
import {
  ContractorBidForm,
  type ExistingBid,
} from "@/components/tenders/contractor-bid-form";
import {
  ContractorAmendments,
  type ContractorAmendment,
} from "@/components/tenders/contractor-amendments";
import {
  AmendmentReview,
  type ReviewAmendment,
} from "@/components/tenders/amendment-review";
import { type BidStatus } from "@/lib/validations/bid";
import { type AmendmentStatus } from "@/lib/validations/amendment";

type BadgeVariant = "default" | "secondary" | "success" | "muted" | "destructive";
const STATUS_VARIANT: Record<TenderStatus, BadgeVariant> = {
  draft: "muted",
  published: "default",
  under_evaluation: "secondary",
  awarded: "success",
  cancelled: "destructive",
};

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  );
}

export default async function TenderDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const { profile } = await requireRole([
    "admin",
    "sr_architect",
    "jr_architect",
    "contractor",
  ]);

  const supabase = createClient();

  const { data: tenderData } = await supabase
    .from("tenders")
    .select("*, project:projects!project_id(name, project_code)")
    .eq("id", params.id)
    .maybeSingle();

  if (!tenderData) notFound();

  const tender = tenderData as unknown as Tender & {
    project: { name: string; project_code: string | null } | null;
  };
  const status = tender.status as TenderStatus;

  // -------------------------------------------------------------------------
  // Contractor: clean, blind, read-only view. Items come from the masking view
  // (item_name/unit/quantity only — no rates, no totals). The bid form is Step 11.
  // -------------------------------------------------------------------------
  if (profile.role === "contractor") {
    // Contractors never see drafts, even if pre-invited.
    if (!["published", "under_evaluation", "awarded"].includes(status)) {
      notFound();
    }

    const { data: itemRows } = await supabase
      .from("boq_items_visible")
      .select("id, item_name, short_description, unit, quantity, display_order")
      .eq("boq_id", tender.boq_id)
      .order("display_order", { ascending: true });
    const items =
      (itemRows as
        | {
            id: string;
            item_name: string;
            short_description: string | null;
            unit: string;
            quantity: number;
            display_order: number;
          }[]
        | null) ?? [];

    // The contractor's own bid (RLS scopes vendor_bids to contractor_id = self).
    const { data: bidRow } = await supabase
      .from("vendor_bids")
      .select("id, status, remarks, total_quoted_amount, submitted_at")
      .eq("tender_id", tender.id)
      .maybeSingle();
    const bid = bidRow as
      | {
          id: string;
          status: BidStatus;
          remarks: string | null;
          total_quoted_amount: number;
          submitted_at: string | null;
        }
      | null;

    // Their existing quoted rates/remarks (via the masking view; own rows only).
    const existingRates: Record<string, number | null> = {};
    const existingItemRemarks: Record<string, string | null> = {};
    if (bid) {
      const { data: bidItemRows } = await supabase
        .from("vendor_bid_items_visible")
        .select("boq_item_id, quoted_rate, remarks")
        .eq("bid_id", bid.id);
      for (const r of (bidItemRows as
        | { boq_item_id: string; quoted_rate: number | null; remarks: string | null }[]
        | null) ?? []) {
        existingRates[r.boq_item_id] = r.quoted_rate;
        existingItemRemarks[r.boq_item_id] = r.remarks;
      }
    }

    const deadlineFuture =
      !!tender.submission_deadline &&
      new Date(tender.submission_deadline).getTime() > Date.now();
    const canBid = status === "published" && deadlineFuture;

    const existingBid: ExistingBid = bid
      ? {
          status: bid.status,
          remarks: bid.remarks,
          total_quoted_amount: bid.total_quoted_amount,
          submitted_at: bid.submitted_at,
        }
      : null;

    // The contractor's own rate negotiations (RLS scopes to requested_by = self).
    // original_rate (the architect's blind rate) is deliberately NOT selected — it
    // must never reach the contractor (CLAUDE.md §4(2),(7)).
    const { data: amendmentRows } = await supabase
      .from("boq_amendments")
      .select(
        "id, boq_item_id, proposed_rate, justification, status, sr_response_note, created_at, resolved_at",
      )
      .eq("tender_id", tender.id)
      .order("created_at", { ascending: false });
    const myAmendments = ((amendmentRows as
      | {
          id: string;
          boq_item_id: string;
          proposed_rate: number;
          justification: string | null;
          status: string;
          sr_response_note: string | null;
          created_at: string;
          resolved_at: string | null;
        }[]
      | null) ?? []).map<ContractorAmendment>((a) => ({
      ...a,
      status: a.status as AmendmentStatus,
    }));

    return (
      <div className="space-y-6">
        <TenderViewedTracker tenderId={tender.id} />

        <div>
          <Link
            href="/tenders"
            className="text-sm text-muted-foreground hover:text-foreground"
          >
            ← Back to tenders
          </Link>
        </div>

        {tender.project?.name && (
          <h1 className="text-2xl font-bold tracking-tight text-primary">
            {tender.project.name}
          </h1>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold tracking-tight">{tender.title}</h2>
          <Badge variant={STATUS_VARIANT[status]}>
            {TENDER_STATUS_LABELS[status]}
          </Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          <span className="font-mono">{tender.tender_number ?? "—"}</span>
          {tender.project?.project_code ? ` · ${tender.project.project_code}` : ""}
        </p>

        {status === "awarded" &&
          (tender.awarded_bid_id && bid && tender.awarded_bid_id === bid.id ? (
            <Card className="border-emerald-200 bg-emerald-50">
              <CardHeader>
                <CardTitle className="text-base text-emerald-900">
                  You have been awarded this tender
                </CardTitle>
                <CardDescription className="text-emerald-800">
                  Congratulations — your bid was selected as the lowest qualified
                  bid (L1). Download your Letter of Intent and awarded rate
                  schedule below.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <a
                  href={`/api/tenders/${tender.id}/loi/export?format=pdf`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Button variant="outline" size="sm">
                    Download LOI (PDF)
                  </Button>
                </a>
                <a
                  href={`/api/tenders/${tender.id}/loi/export?format=xlsx`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Button variant="outline" size="sm">
                    Rate schedule (Excel)
                  </Button>
                </a>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="py-4 text-sm text-muted-foreground">
                This tender has been awarded to another bidder and is now closed.
                Thank you for participating.
              </CardContent>
            </Card>
          ))}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Tender details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <Detail
              label="Submission deadline"
              value={tender.submission_deadline ? formatDate(tender.submission_deadline) : "—"}
            />
            <Detail
              label="Site visit required"
              value={tender.site_visit_required ? "Yes" : "No"}
            />
            <Detail
              label="Bid bond required"
              value={
                tender.bid_bond_required
                  ? tender.bid_bond_amount != null
                    ? formatINR(tender.bid_bond_amount)
                    : "Yes"
                  : "No"
              }
            />
            {tender.description && (
              <p className="pt-2 text-sm text-muted-foreground">
                {tender.description}
              </p>
            )}
          </CardContent>
        </Card>

        <ContractorBidForm
          tenderId={tender.id}
          deadline={tender.submission_deadline}
          items={items.map((it) => ({
            id: it.id,
            item_name: it.item_name,
            short_description: it.short_description,
            unit: it.unit,
            quantity: it.quantity,
          }))}
          canBid={canBid}
          existingBid={existingBid}
          existingRates={existingRates}
          existingRemarks={existingItemRemarks}
        />

        <ContractorAmendments
          tenderId={tender.id}
          canBid={canBid}
          items={items.map((it) => ({
            id: it.id,
            item_name: it.item_name,
            unit: it.unit,
            quantity: it.quantity,
          }))}
          amendments={myAmendments}
        />

        {tender.terms_conditions && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Terms &amp; conditions</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="whitespace-pre-wrap text-sm text-muted-foreground">
                {tender.terms_conditions}
              </p>
            </CardContent>
          </Card>
        )}
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Internal: tender info + management (invite / publish / cancel / delete).
  // -------------------------------------------------------------------------
  const [
    { data: boq },
    { data: invRows },
    { data: contractorRows },
    { data: amendmentRows },
  ] = await Promise.all([
      supabase
        .from("boqs")
        .select("id, boq_number, title, grand_total")
        .eq("id", tender.boq_id)
        .maybeSingle(),
      supabase
        .from("tender_invitations")
        .select("id, contractor_id, status, email_sent_at, viewed_at")
        .eq("tender_id", tender.id)
        .order("invited_at", { ascending: true }),
      supabase
        .from("profiles")
        .select("id, full_name, email, company_name, specializations")
        .eq("role", "contractor")
        .eq("is_active", true)
        .order("full_name", { ascending: true }),
      // Negotiations on this tender (RLS: manages_tender — internal staff see all).
      supabase
        .from("boq_amendments")
        .select(
          "id, boq_item_id, requested_by, original_rate, proposed_rate, justification, status, sr_response_note, created_at, resolved_at",
        )
        .eq("tender_id", tender.id)
        .order("created_at", { ascending: false }),
    ]);

  const sourceBoq = boq as
    | { id: string; boq_number: string | null; title: string; grand_total: number }
    | null;

  const invitationsRaw =
    (invRows as
      | {
          id: string;
          contractor_id: string;
          status: string;
          email_sent_at: string | null;
          viewed_at: string | null;
        }[]
      | null) ?? [];

  const contractors = (contractorRows as ContractorOption[] | null) ?? [];
  const byId = new Map(contractors.map((c) => [c.id, c]));

  const invitations: ManagerInvitation[] = invitationsRaw.map((inv) => {
    const c = byId.get(inv.contractor_id);
    return {
      ...inv,
      contractor: c
        ? { full_name: c.full_name, email: c.email, company_name: c.company_name }
        : null,
    };
  });

  // Negotiations: resolve item + contractor names for the review surface.
  const amendmentsRaw =
    (amendmentRows as
      | {
          id: string;
          boq_item_id: string;
          requested_by: string;
          original_rate: number;
          proposed_rate: number;
          justification: string | null;
          status: string;
          sr_response_note: string | null;
          created_at: string;
          resolved_at: string | null;
        }[]
      | null) ?? [];

  const itemNameById = new Map<string, string>();
  if (amendmentsRaw.length > 0) {
    const itemIds = [...new Set(amendmentsRaw.map((a) => a.boq_item_id))];
    const { data: itemNameRows } = await supabase
      .from("boq_items")
      .select("id, item_name")
      .in("id", itemIds);
    for (const r of (itemNameRows as { id: string; item_name: string }[] | null) ??
      []) {
      itemNameById.set(r.id, r.item_name);
    }
  }

  const amendments: ReviewAmendment[] = amendmentsRaw.map((a) => ({
    id: a.id,
    boq_item_id: a.boq_item_id,
    item_name: itemNameById.get(a.boq_item_id) ?? "Item",
    contractor_name: byId.get(a.requested_by)?.full_name ?? "Contractor",
    original_rate: a.original_rate,
    proposed_rate: a.proposed_rate,
    justification: a.justification,
    status: a.status as AmendmentStatus,
    sr_response_note: a.sr_response_note,
    created_at: a.created_at,
    resolved_at: a.resolved_at,
  }));

  // Negotiation is the Sr's job (§3); admin can act too. Jr sees it read-only.
  const canResolveAmendments =
    profile.role === "admin" || profile.role === "sr_architect";

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/tenders"
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          ← Back to tenders
        </Link>
      </div>

      <div className="flex flex-col gap-4 border-b pb-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-1.5">
          {tender.project?.name && (
            <h1 className="text-2xl font-bold tracking-tight text-primary">
              {tender.project.name}
            </h1>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-medium text-foreground">{tender.title}</h2>
            <Badge variant={STATUS_VARIANT[status]}>
              {TENDER_STATUS_LABELS[status]}
            </Badge>
          </div>
          <p className="font-mono text-xs text-muted-foreground">
            {tender.tender_number ?? "—"}
            {tender.project?.project_code ? ` · ${tender.project.project_code}` : ""}
          </p>
        </div>

        {canResolveAmendments &&
          ["published", "under_evaluation", "awarded"].includes(status) && (
            <div className="flex shrink-0 flex-wrap gap-2">
              <Link
                href={`/tenders/${tender.id}/matrix`}
                className="inline-flex h-9 items-center justify-center rounded-md border border-input bg-background px-4 text-sm font-medium ring-offset-background transition-colors hover:bg-accent hover:text-accent-foreground"
              >
                Open comparison matrix →
              </Link>
              <Link
                href={`/negotiations/${tender.id}`}
                className="inline-flex h-9 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground ring-offset-background transition-colors hover:bg-primary/90"
              >
                Negotiate bids →
              </Link>
            </div>
          )}
      </div>

      <Card>
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 p-6 [&::-webkit-details-marker]:hidden">
            <span className="text-base font-semibold leading-none tracking-tight">
              Tender details
            </span>
            <span className="text-sm text-muted-foreground transition-colors group-hover:text-foreground">
              <span className="group-open:hidden">Show ▾</span>
              <span className="hidden group-open:inline">Hide ▴</span>
            </span>
          </summary>
          <div className="space-y-2 px-6 pb-6">
            <Detail
              label="Source BOQ"
              value={sourceBoq ? `${sourceBoq.title} (${sourceBoq.boq_number ?? "—"})` : "—"}
            />
            {sourceBoq && (
              <div className="text-right">
                <Link
                  href={`/boqs/${sourceBoq.id}`}
                  className="text-sm text-primary underline-offset-4 hover:underline"
                >
                  Open BOQ · {formatINR(sourceBoq.grand_total)}
                </Link>
              </div>
            )}
            <Detail
              label="Submission deadline"
              value={tender.submission_deadline ? formatDate(tender.submission_deadline) : "Not set"}
            />
            <Detail
              label="Site visit required"
              value={tender.site_visit_required ? "Yes" : "No"}
            />
            <Detail
              label="Bid bond required"
              value={
                tender.bid_bond_required
                  ? tender.bid_bond_amount != null
                    ? formatINR(tender.bid_bond_amount)
                    : "Yes"
                  : "No"
              }
            />
            {tender.description && (
              <p className="pt-2 text-sm text-muted-foreground">{tender.description}</p>
            )}
          </div>
        </details>
      </Card>

      {status === "cancelled" ? (
        <Card>
          <CardContent className="py-6 text-center text-sm text-muted-foreground">
            This tender was cancelled.
          </CardContent>
        </Card>
      ) : (
        <TenderManager
          tender={{
            id: tender.id,
            status,
            title: tender.title,
            description: tender.description,
            site_visit_required: tender.site_visit_required,
            bid_bond_required: tender.bid_bond_required,
            bid_bond_amount: tender.bid_bond_amount,
            terms_conditions: tender.terms_conditions,
          }}
          invitations={invitations}
          contractors={contractors}
          canAddVendor={
            profile.role === "admin" || profile.role === "sr_architect"
          }
        />
      )}

      {(amendments.length > 0 ||
        ["published", "under_evaluation", "awarded"].includes(status)) && (
        <AmendmentReview
          amendments={amendments}
          canResolve={canResolveAmendments}
        />
      )}
    </div>
  );
}
