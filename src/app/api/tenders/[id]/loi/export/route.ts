import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatDate } from "@/lib/format";
import {
  buildLoiHtml,
  buildLoiXls,
  awardFileSlug,
  type AwardLineItem,
  type LoiExport,
} from "@/lib/exports/award";

// Authenticated, per-user — never cache.
export const dynamic = "force-dynamic";

// GET /api/tenders/:id/loi/export?format=xlsx|pdf
// Branded Letter of Intent + awarded rate schedule (CLAUDE.md §8 award emails).
//
// Authorization is done with the caller's RLS session: we load the tender and
// the AWARDED bid through RLS, so the row only comes back for (a) internal
// admin/sr with project access, or (b) the winning contractor (own bid). A
// non-winning contractor or a jr gets nothing -> 403. Once authorized, the
// document is assembled with the admin client from known IDs — this is the
// winner's own rates plus non-secret BOQ descriptions, which they may see, and
// it sidesteps the contractor's lack of base-table access to boq_sections/items.
export async function GET(
  request: Request,
  { params }: { params: { id: string } },
) {
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });

  const format = new URL(request.url).searchParams.get("format") ?? "pdf";
  if (format !== "pdf" && format !== "xlsx") {
    return new NextResponse("Unsupported format", { status: 400 });
  }

  // Load the tender via RLS (internal staff or invited contractor can see it).
  const { data: tenderRow } = await supabase
    .from("tenders")
    .select("id, status, boq_id, tender_number, title, awarded_bid_id")
    .eq("id", params.id)
    .maybeSingle();
  if (!tenderRow) return new NextResponse("Not found", { status: 404 });

  const tender = tenderRow as {
    id: string;
    status: string;
    boq_id: string;
    tender_number: string | null;
    title: string;
    awarded_bid_id: string | null;
  };

  if (tender.status !== "awarded" || !tender.awarded_bid_id) {
    return new NextResponse("This tender has not been awarded yet.", {
      status: 404,
    });
  }

  // Authorization gate: only those who may SEE the awarded bid get the LOI.
  // RLS scopes vendor_bids to the owning contractor + internal admin/sr.
  const { data: bidRow } = await supabase
    .from("vendor_bids")
    .select("id, contractor_id, total_quoted_amount")
    .eq("id", tender.awarded_bid_id)
    .maybeSingle();
  if (!bidRow) return new NextResponse("Forbidden", { status: 403 });

  const bid = bidRow as {
    id: string;
    contractor_id: string;
    total_quoted_amount: number;
  };

  // Assemble the document with the admin client (caller already authorized).
  const admin = createAdminClient();
  const [
    { data: contractorRow },
    { data: projectJoin },
    { data: sectionRows },
    { data: itemRows },
    { data: rateRows },
  ] = await Promise.all([
    admin
      .from("profiles")
      .select("full_name, company_name")
      .eq("id", bid.contractor_id)
      .maybeSingle(),
    admin
      .from("tenders")
      .select("project:projects!project_id(name)")
      .eq("id", tender.id)
      .maybeSingle(),
    admin
      .from("boq_sections")
      .select("id, section_name, display_order")
      .eq("boq_id", tender.boq_id)
      .order("display_order", { ascending: true }),
    admin
      .from("boq_items")
      .select("id, section_id, item_name, unit, quantity, display_order")
      .eq("boq_id", tender.boq_id)
      .order("display_order", { ascending: true }),
    admin
      .from("vendor_bid_items")
      .select("boq_item_id, quoted_rate, quoted_amount")
      .eq("bid_id", bid.id),
  ]);

  const contractor = contractorRow as
    | { full_name: string; company_name: string | null }
    | null;
  const projectName =
    (projectJoin as unknown as { project: { name: string } | null } | null)
      ?.project?.name ?? null;

  type SecRow = { id: string; section_name: string; display_order: number };
  type ItemRow = {
    id: string;
    section_id: string;
    item_name: string;
    unit: string;
    quantity: number;
    display_order: number;
  };
  const sections = (sectionRows as SecRow[] | null) ?? [];
  const allItems = (itemRows as ItemRow[] | null) ?? [];

  const rateByItem = new Map<string, { rate: number; amount: number }>();
  for (const r of (rateRows as
    | { boq_item_id: string; quoted_rate: number; quoted_amount: number }[]
    | null) ?? []) {
    rateByItem.set(r.boq_item_id, {
      rate: r.quoted_rate,
      amount: r.quoted_amount,
    });
  }

  // Order items by section (display_order) then item (display_order).
  const itemsBySection = new Map<string, ItemRow[]>();
  for (const it of allItems) {
    const list = itemsBySection.get(it.section_id) ?? [];
    list.push(it);
    itemsBySection.set(it.section_id, list);
  }
  const sectionNameById = new Map(sections.map((s) => [s.id, s.section_name]));

  const items: AwardLineItem[] = [];
  const pushItem = (it: ItemRow, sectionName: string) => {
    const q = rateByItem.get(it.id);
    items.push({
      sectionName,
      itemName: it.item_name,
      unit: it.unit,
      quantity: it.quantity,
      rate: q?.rate ?? 0,
      amount: q?.amount ?? 0,
    });
  };
  for (const s of sections) {
    const list = (itemsBySection.get(s.id) ?? []).sort(
      (a, b) => a.display_order - b.display_order,
    );
    for (const it of list) pushItem(it, s.section_name);
  }
  // Defensive: any item whose section wasn't returned.
  for (const it of allItems) {
    if (!sectionNameById.has(it.section_id)) pushItem(it, "Other");
  }

  const data: LoiExport = {
    tenderNumber: tender.tender_number,
    tenderTitle: tender.title,
    projectName,
    contractorName: contractor?.full_name ?? "Contractor",
    contractorCompany: contractor?.company_name ?? null,
    awardedTotal: bid.total_quoted_amount,
    generatedAt: formatDate(new Date()),
    items,
  };

  const slug = `${awardFileSlug(tender.tender_number ?? tender.title)}-loi`;

  if (format === "xlsx") {
    return new NextResponse(buildLoiXls(data), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.ms-excel; charset=utf-8",
        "Content-Disposition": `attachment; filename="${slug}.xls"`,
        "Cache-Control": "no-store",
      },
    });
  }

  return new NextResponse(buildLoiHtml(data), {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
