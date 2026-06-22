import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadMatrixData } from "@/app/(app)/tenders/[id]/matrix/load";
import {
  TENDER_STATUS_LABELS,
  type TenderStatus,
} from "@/lib/validations/tender";
import { Badge } from "@/components/ui/badge";
import {
  NegotiationWorkspace,
  type NegBid,
  type NegItem,
  type BidItemInfo,
  type ExistingNeg,
  type NegVersion,
} from "@/components/negotiations/negotiation-workspace";

type BadgeVariant = "default" | "secondary" | "success" | "muted" | "destructive";
const STATUS_VARIANT: Record<TenderStatus, BadgeVariant> = {
  draft: "muted",
  published: "default",
  under_evaluation: "secondary",
  awarded: "success",
  cancelled: "destructive",
};

// Per-tender negotiation editor — Admin + Sr. Architect only. Reuses the matrix
// loader so the items/bids match the comparison matrix exactly, then layers in
// the bid_item ids (FK targets for negotiated rows) and any saved negotiations.
export default async function NegotiationDetailPage({
  params,
}: {
  params: { id: string };
}) {
  await requireRole(["admin", "sr_architect"]);

  const supabase = createClient();
  const matrix = await loadMatrixData(supabase, params.id);
  if (!matrix) notFound();

  const status = matrix.tender.status as TenderStatus;

  // bid_item ids + quoted rates for the submitted bids, keyed by bid → boq item.
  const bidIds = matrix.bids.map((b) => b.id);
  const bidItems: Record<string, Record<string, BidItemInfo>> = {};
  if (bidIds.length > 0) {
    const { data } = await supabase
      .from("vendor_bid_items")
      .select("id, bid_id, boq_item_id, quoted_rate")
      .in("bid_id", bidIds);
    for (const r of (data as
      | { id: string; bid_id: string; boq_item_id: string; quoted_rate: number }[]
      | null) ?? []) {
      (bidItems[r.bid_id] ??= {})[r.boq_item_id] = {
        bid_item_id: r.id,
        quoted_rate: r.quoted_rate,
      };
    }
  }

  // Existing negotiations on this tender, keyed by bid.
  const negotiations: Record<string, ExistingNeg> = {};
  const { data: negRows } = await supabase
    .from("tender_negotiations")
    .select(
      "id, bid_id, status, overall_discount_pct, overall_discount_amount, notes",
    )
    .eq("tender_id", params.id);
  const negRowsTyped =
    (negRows as
      | {
          id: string;
          bid_id: string;
          status: string;
          overall_discount_pct: number;
          overall_discount_amount: number;
          notes: string | null;
        }[]
      | null) ?? [];
  if (negRowsTyped.length > 0) {
    const { data: negItemRows } = await supabase
      .from("tender_negotiation_items")
      .select("negotiation_id, bid_item_id, negotiated_rate, remarks")
      .in(
        "negotiation_id",
        negRowsTyped.map((n) => n.id),
      );
    const itemsByNeg = new Map<
      string,
      Record<string, { negotiated_rate: number; remarks: string | null }>
    >();
    for (const it of (negItemRows as
      | {
          negotiation_id: string;
          bid_item_id: string;
          negotiated_rate: number;
          remarks: string | null;
        }[]
      | null) ?? []) {
      const m = itemsByNeg.get(it.negotiation_id) ?? {};
      m[it.bid_item_id] = { negotiated_rate: it.negotiated_rate, remarks: it.remarks };
      itemsByNeg.set(it.negotiation_id, m);
    }

    // Version history per negotiation (newest first).
    const versionsByNeg = new Map<string, NegVersion[]>();
    const { data: verRows } = await supabase
      .from("tender_negotiation_versions")
      .select(
        "negotiation_id, version_number, negotiated_total, overall_discount_pct, overall_discount_amount, notes, created_at",
      )
      .in(
        "negotiation_id",
        negRowsTyped.map((n) => n.id),
      )
      .order("version_number", { ascending: false });
    for (const v of (verRows as
      | {
          negotiation_id: string;
          version_number: number;
          negotiated_total: number;
          overall_discount_pct: number;
          overall_discount_amount: number;
          notes: string | null;
          created_at: string;
        }[]
      | null) ?? []) {
      const arr = versionsByNeg.get(v.negotiation_id) ?? [];
      arr.push({
        version_number: v.version_number,
        negotiated_total: v.negotiated_total,
        overall_discount_pct: v.overall_discount_pct,
        overall_discount_amount: v.overall_discount_amount,
        notes: v.notes,
        created_at: v.created_at,
      });
      versionsByNeg.set(v.negotiation_id, arr);
    }

    for (const n of negRowsTyped) {
      negotiations[n.bid_id] = {
        id: n.id,
        status: n.status === "finalized" ? "finalized" : "draft",
        overall_discount_pct: n.overall_discount_pct,
        overall_discount_amount: n.overall_discount_amount,
        notes: n.notes,
        items: itemsByNeg.get(n.id) ?? {},
        versions: versionsByNeg.get(n.id) ?? [],
      };
    }
  }

  const bids: NegBid[] = matrix.bids.map((b) => ({
    id: b.id,
    name: b.name,
    company: b.company,
    total: b.total,
    isAwarded: matrix.tender.awarded_bid_id === b.id,
  }));

  const items: NegItem[] = matrix.items.map((it) => ({
    boq_item_id: it.id,
    section_name: it.section_name,
    item_name: it.item_name,
    unit: it.unit,
    quantity: it.quantity,
    architect_rate: it.architect_rate,
  }));

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/negotiations"
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          ← Back to negotiations
        </Link>
      </div>

      {matrix.tender.project_name && (
        <p className="text-sm font-semibold text-primary">
          {matrix.tender.project_name}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-bold tracking-tight">{matrix.tender.title}</h1>
        <Badge variant={STATUS_VARIANT[status]}>
          {TENDER_STATUS_LABELS[status]}
        </Badge>
      </div>
      <p className="text-sm text-muted-foreground">
        <span className="font-mono">{matrix.tender.tender_number ?? "—"}</span>
        {" · "}
        <Link
          href={`/tenders/${matrix.tender.id}`}
          className="text-primary underline-offset-4 hover:underline"
        >
          Open tender
        </Link>
        {" · "}
        <Link
          href={`/tenders/${matrix.tender.id}/matrix`}
          className="text-primary underline-offset-4 hover:underline"
        >
          Comparison matrix
        </Link>
      </p>

      <NegotiationWorkspace
        tenderId={matrix.tender.id}
        bids={bids}
        items={items}
        bidItems={bidItems}
        negotiations={negotiations}
      />
    </div>
  );
}
