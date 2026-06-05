import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";
import { buildComparisonMatrix } from "@/lib/comparison";
import {
  buildComparisonHtml,
  buildComparisonXls,
  exportFileSlug,
  type ComparisonExport,
} from "@/lib/exports/comparison";
import { loadMatrixData } from "@/app/(app)/tenders/[id]/matrix/load";

// Authenticated, per-user — never cache.
export const dynamic = "force-dynamic";

// GET /api/tenders/:id/matrix/export?format=xlsx|pdf
// Branded comparison-matrix export (CLAUDE.md §12). Sr/Admin ONLY (§4(4)): we
// check the caller's role explicitly here, and RLS independently ensures only
// admin/sr with project access can read the bids that populate it.
export async function GET(
  request: Request,
  { params }: { params: { id: string } },
) {
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });

  // Explicit role gate — the matrix is for Senior Architects / Admins only.
  const { data: profileRow } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  const role = (profileRow as { role: string } | null)?.role;
  if (role !== "admin" && role !== "sr_architect") {
    return new NextResponse("Forbidden", { status: 403 });
  }

  const format = new URL(request.url).searchParams.get("format") ?? "pdf";
  if (format !== "pdf" && format !== "xlsx") {
    return new NextResponse("Unsupported format", { status: 400 });
  }

  const loaded = await loadMatrixData(supabase, params.id);
  if (!loaded) return new NextResponse("Not found", { status: 404 });

  const data: ComparisonExport = {
    tenderNumber: loaded.tender.tender_number,
    title: loaded.tender.title,
    projectName: loaded.tender.project_name,
    generatedAt: formatDate(new Date()),
    matrix: buildComparisonMatrix({
      items: loaded.items,
      bids: loaded.bids,
      rates: loaded.rates,
    }),
  };

  const slug = `${exportFileSlug(loaded.tender.tender_number ?? loaded.tender.title)}-comparison`;

  if (format === "xlsx") {
    return new NextResponse(buildComparisonXls(data), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.ms-excel; charset=utf-8",
        "Content-Disposition": `attachment; filename="${slug}.xls"`,
        "Cache-Control": "no-store",
      },
    });
  }

  return new NextResponse(buildComparisonHtml(data), {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
