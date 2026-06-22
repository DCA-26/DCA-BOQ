import type { createClient } from "@/lib/supabase/server";
import type {
  MatrixBidInput,
  MatrixItemInput,
  MatrixRateInput,
} from "@/lib/comparison";
import {
  buildFinalizedNegotiations,
  type FinalizedNegotiation,
} from "@/lib/award";

// =============================================================================
// Shared data loader for the Comparison Matrix (Step 13). Used by BOTH the matrix
// page and the export Route Handler so their queries (and therefore the matrix)
// can never drift apart. NOT a "use server" module — it's a plain server-side
// helper that operates on a caller-supplied RLS client.
//
// Security: every read goes through the caller's RLS session. Only SUBMITTED bids
// are loaded. vendor_bids / vendor_bid_items are visible in full ONLY to
// admin/sr with project access (migration 7); jr has no policy and a contractor
// sees only their own bid — so a non-privileged caller simply gets an empty/
// partial set. The page/route ALSO role-gate to admin/sr as the explicit boundary.
// =============================================================================

type DbClient = ReturnType<typeof createClient>;

export type MatrixData = {
  tender: {
    id: string;
    status: string;
    tender_number: string | null;
    title: string;
    project_name: string | null;
    submission_deadline: string | null;
    awarded_bid_id: string | null;
  };
  items: MatrixItemInput[];
  bids: MatrixBidInput[];
  rates: MatrixRateInput[];
};

export async function loadMatrixData(
  supabase: DbClient,
  tenderId: string,
): Promise<MatrixData | null> {
  const { data: tenderRow } = await supabase
    .from("tenders")
    .select(
      "id, status, boq_id, tender_number, title, submission_deadline, awarded_bid_id, project:projects!project_id(name)",
    )
    .eq("id", tenderId)
    .maybeSingle();
  if (!tenderRow) return null;

  const tender = tenderRow as unknown as {
    id: string;
    status: string;
    boq_id: string;
    tender_number: string | null;
    title: string;
    submission_deadline: string | null;
    awarded_bid_id: string | null;
    project: { name: string } | null;
  };

  const [{ data: sectionRows }, { data: itemRows }, { data: bidRows }] =
    await Promise.all([
      supabase
        .from("boq_sections")
        .select("id, section_name, display_order")
        .eq("boq_id", tender.boq_id)
        .order("display_order", { ascending: true }),
      supabase
        .from("boq_items")
        .select(
          "id, section_id, item_name, unit, quantity, architect_rate, display_order",
        )
        .eq("boq_id", tender.boq_id)
        .order("display_order", { ascending: true }),
      // Only submitted bids count toward the comparison.
      supabase
        .from("vendor_bids")
        .select("id, contractor_id, total_quoted_amount, submitted_at")
        .eq("tender_id", tender.id)
        .eq("status", "submitted"),
    ]);

  type SecRow = { id: string; section_name: string; display_order: number };
  type ItemRow = {
    id: string;
    section_id: string;
    item_name: string;
    unit: string;
    quantity: number;
    architect_rate: number;
    display_order: number;
  };
  type BidRow = {
    id: string;
    contractor_id: string;
    total_quoted_amount: number;
    submitted_at: string | null;
  };

  const sections = (sectionRows as SecRow[] | null) ?? [];
  const allItems = (itemRows as ItemRow[] | null) ?? [];
  const bidRowsTyped = (bidRows as BidRow[] | null) ?? [];

  // Order items by section (display_order) then item (display_order), carrying the
  // section name onto each row for grouped rendering.
  const sectionNameById = new Map(sections.map((s) => [s.id, s.section_name]));
  const itemsBySection = new Map<string, ItemRow[]>();
  for (const it of allItems) {
    const list = itemsBySection.get(it.section_id) ?? [];
    list.push(it);
    itemsBySection.set(it.section_id, list);
  }
  const items: MatrixItemInput[] = [];
  for (const s of sections) {
    const list = (itemsBySection.get(s.id) ?? []).sort(
      (a, b) => a.display_order - b.display_order,
    );
    for (const it of list) {
      items.push({
        id: it.id,
        section_name: s.section_name,
        item_name: it.item_name,
        unit: it.unit,
        quantity: it.quantity,
        architect_rate: it.architect_rate,
      });
    }
  }
  // Defensive: include any items whose section wasn't returned (shouldn't happen).
  for (const it of allItems) {
    if (!sectionNameById.has(it.section_id)) {
      items.push({
        id: it.id,
        section_name: "Other",
        item_name: it.item_name,
        unit: it.unit,
        quantity: it.quantity,
        architect_rate: it.architect_rate,
      });
    }
  }

  // Resolve contractor names/company for the bid columns.
  const contractorIds = [...new Set(bidRowsTyped.map((b) => b.contractor_id))];
  const nameById = new Map<string, { full_name: string; company_name: string | null }>();
  if (contractorIds.length > 0) {
    const { data: profileRows } = await supabase
      .from("profiles")
      .select("id, full_name, company_name")
      .in("id", contractorIds);
    for (const p of (profileRows as
      | { id: string; full_name: string; company_name: string | null }[]
      | null) ?? []) {
      nameById.set(p.id, { full_name: p.full_name, company_name: p.company_name });
    }
  }

  const bids: MatrixBidInput[] = bidRowsTyped
    .map((b) => ({
      id: b.id,
      contractor_id: b.contractor_id,
      name: nameById.get(b.contractor_id)?.full_name ?? "Contractor",
      company: nameById.get(b.contractor_id)?.company_name ?? null,
      total: b.total_quoted_amount,
      submitted_at: b.submitted_at,
    }))
    // Lowest total first so L1 reads left-most; tiebreak by name for stability.
    .sort((a, b) => a.total - b.total || a.name.localeCompare(b.name));

  // Quoted rates for every submitted bid's items.
  let rates: MatrixRateInput[] = [];
  const bidIds = bids.map((b) => b.id);
  if (bidIds.length > 0) {
    const { data: rateRows } = await supabase
      .from("vendor_bid_items")
      .select("bid_id, boq_item_id, quoted_rate")
      .in("bid_id", bidIds);
    rates = ((rateRows as
      | { bid_id: string; boq_item_id: string; quoted_rate: number }[]
      | null) ?? []).map((r) => ({
      bid_id: r.bid_id,
      boq_item_id: r.boq_item_id,
      quoted_rate: r.quoted_rate,
    }));
  }

  return {
    tender: {
      id: tender.id,
      status: tender.status,
      tender_number: tender.tender_number,
      title: tender.title,
      project_name: tender.project?.name ?? null,
      submission_deadline: tender.submission_deadline,
      awarded_bid_id: tender.awarded_bid_id,
    },
    items,
    bids,
    rates,
  };
}

// Finalized internal negotiations for a tender, folded to per-bid totals. Used to
// rank bids for award by their negotiated total (CLAUDE.md §11). DRAFT
// negotiations are deliberately excluded — only a finalized one moves a bid's
// effective total. RLS scopes tender_negotiations(_items) to admin/sr with
// project access, so a non-privileged caller simply gets an empty map.
export async function loadFinalizedNegotiations(
  supabase: DbClient,
  tenderId: string,
): Promise<Map<string, FinalizedNegotiation>> {
  const { data: negRows } = await supabase
    .from("tender_negotiations")
    .select("id, bid_id, overall_discount_amount")
    .eq("tender_id", tenderId)
    .eq("status", "finalized");
  const negotiations =
    (negRows as
      | { id: string; bid_id: string; overall_discount_amount: number }[]
      | null) ?? [];
  if (negotiations.length === 0) return new Map();

  const { data: itemRows } = await supabase
    .from("tender_negotiation_items")
    .select("negotiation_id, negotiated_amount")
    .in(
      "negotiation_id",
      negotiations.map((n) => n.id),
    );
  const items =
    (itemRows as { negotiation_id: string; negotiated_amount: number }[] | null) ?? [];

  return buildFinalizedNegotiations(negotiations, items);
}
