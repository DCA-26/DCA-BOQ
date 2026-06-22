import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";
import {
  buildAggregationHtml,
  buildAggregationXls,
  exportFileSlug,
  type AggregationExport,
  type ExportItem,
} from "@/lib/exports/aggregation";

// Authenticated pages/handlers are per-user — never cache.
export const dynamic = "force-dynamic";

// GET /api/projects/:id/aggregate/export?format=xlsx|pdf&boqs=id1,id2,...
// Ad-hoc, branded export of a live BOQ selection within a single project — the
// project-level aggregator (CLAUDE.md §9) with no saved aggregation row. Access
// is enforced by RLS: the project, its BOQs, sections and items are all read
// through the signed-in user's session, so only internal staff with project
// access can produce the file. Requested BOQ ids are additionally constrained to
// the project so nothing outside it can be pulled in by id.
export async function GET(
  request: Request,
  { params }: { params: { id: string } },
) {
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const url = new URL(request.url);
  const format = url.searchParams.get("format") ?? "pdf";
  if (format !== "pdf" && format !== "xlsx") {
    return new NextResponse("Unsupported format", { status: 400 });
  }

  // Project header (RLS: internal + project access, else no row).
  const { data: projectRow } = await supabase
    .from("projects")
    .select("id, name, project_code")
    .eq("id", params.id)
    .maybeSingle();

  if (!projectRow) {
    return new NextResponse("Not found", { status: 404 });
  }
  const project = projectRow as {
    id: string;
    name: string;
    project_code: string | null;
  };

  // Requested selection (comma-separated). Empty/absent → all BOQs in project.
  const requested = (url.searchParams.get("boqs") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const wanted = new Set(requested);

  const data: AggregationExport = {
    aggregationName: `${project.name} — Aggregated BOQ`,
    projectName: project.name,
    projectCode: project.project_code,
    generatedAt: formatDate(new Date()),
    boqs: [],
    combined: { subtotal: 0, total_gst: 0, grand_total: 0 },
  };

  // All BOQs in the project (RLS-scoped), then narrow to the requested set.
  const { data: allBoqRows } = await supabase
    .from("boqs")
    .select("id, boq_number, title, status, subtotal, total_gst, grand_total")
    .eq("project_id", project.id);

  type BoqRow = {
    id: string;
    boq_number: string | null;
    title: string;
    status: string;
    subtotal: number;
    total_gst: number;
    grand_total: number;
  };
  const projectBoqs = (allBoqRows as BoqRow[] | null) ?? [];
  const selectedBoqs =
    wanted.size > 0
      ? projectBoqs.filter((b) => wanted.has(b.id))
      : projectBoqs;
  const boqIds = selectedBoqs.map((b) => b.id);

  if (boqIds.length > 0) {
    const [{ data: sectionRows }, { data: itemRows }] = await Promise.all([
      supabase
        .from("boq_sections")
        .select(
          "id, boq_id, section_name, section_type, section_total, display_order",
        )
        .in("boq_id", boqIds)
        .order("display_order", { ascending: true }),
      supabase
        .from("boq_items")
        .select(
          "id, boq_id, section_id, item_code, item_name, unit, quantity, architect_rate, gst_percent, length, width, amount, gst_amount, total_with_gst, display_order",
        )
        .in("boq_id", boqIds)
        .order("display_order", { ascending: true }),
    ]);

    type SecRow = {
      id: string;
      boq_id: string;
      section_name: string;
      section_type: string;
      section_total: number;
      display_order: number;
    };
    type ItemRow = ExportItem & { id: string; boq_id: string; section_id: string };

    const sections = (sectionRows as SecRow[] | null) ?? [];
    const items = (itemRows as ItemRow[] | null) ?? [];

    const itemsBySection = new Map<string, ItemRow[]>();
    for (const it of items) {
      const list = itemsBySection.get(it.section_id) ?? [];
      list.push(it);
      itemsBySection.set(it.section_id, list);
    }
    const sectionsByBoq = new Map<string, SecRow[]>();
    for (const s of sections) {
      const list = sectionsByBoq.get(s.boq_id) ?? [];
      list.push(s);
      sectionsByBoq.set(s.boq_id, list);
    }

    // Stable order: by BOQ number, then title.
    selectedBoqs.sort((a, b) =>
      (a.boq_number ?? a.title).localeCompare(b.boq_number ?? b.title),
    );

    for (const b of selectedBoqs) {
      const secs = (sectionsByBoq.get(b.id) ?? []).map((s) => ({
        section_name: s.section_name,
        section_type: s.section_type,
        section_total: s.section_total,
        items: (itemsBySection.get(s.id) ?? []).map((it) => ({
          item_code: it.item_code,
          item_name: it.item_name,
          unit: it.unit,
          quantity: it.quantity,
          architect_rate: it.architect_rate,
          gst_percent: it.gst_percent,
          length: it.length,
          width: it.width,
          amount: it.amount,
          gst_amount: it.gst_amount,
          total_with_gst: it.total_with_gst,
        })),
      }));
      data.boqs.push({
        boq_number: b.boq_number,
        title: b.title,
        status: b.status,
        subtotal: b.subtotal,
        total_gst: b.total_gst,
        grand_total: b.grand_total,
        sections: secs,
      });
      data.combined.subtotal += b.subtotal;
      data.combined.total_gst += b.total_gst;
      data.combined.grand_total += b.grand_total;
    }
  }

  const slug = exportFileSlug(`${project.project_code ?? project.name}-aggregate`);

  if (format === "xlsx") {
    const body = buildAggregationXls(data);
    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.ms-excel; charset=utf-8",
        "Content-Disposition": `attachment; filename="${slug}.xls"`,
        "Cache-Control": "no-store",
      },
    });
  }

  // PDF: print-ready HTML that opens the print dialog on load.
  const body = buildAggregationHtml(data);
  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
