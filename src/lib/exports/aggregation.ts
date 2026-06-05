import { formatINR } from "@/lib/format";

// =============================================================================
// Aggregation export builders (Step 9). Pure data → string functions, shared by
// the export Route Handler. Two dependency-free, server-side formats:
//   • Excel  — SpreadsheetML 2003 XML (.xls, application/vnd.ms-excel): a real
//              multi-sheet workbook that opens in Excel/LibreOffice/Sheets.
//   • PDF    — a branded, print-optimised HTML document that triggers the print
//              dialog on load (user saves as PDF). A headless renderer can be
//              swapped in later without touching the data layer.
// Both are branded "Design Consultant Architect (DCA)" per CLAUDE.md §9.
// =============================================================================

const BRAND = "Design Consultant Architect (DCA)";

export type ExportItem = {
  item_code: string | null;
  item_name: string;
  unit: string;
  quantity: number;
  architect_rate: number;
  gst_percent: number;
  length: number | null;
  width: number | null;
  amount: number;
  gst_amount: number;
  total_with_gst: number;
};

export type ExportSection = {
  section_name: string;
  section_type: string;
  section_total: number;
  items: ExportItem[];
};

export type ExportBoq = {
  boq_number: string | null;
  title: string;
  status: string;
  subtotal: number;
  total_gst: number;
  grand_total: number;
  sections: ExportSection[];
};

export type AggregationExport = {
  aggregationName: string;
  projectName: string;
  projectCode: string | null;
  generatedAt: string; // pre-formatted DD MMM YYYY
  boqs: ExportBoq[];
  combined: { subtotal: number; total_gst: number; grand_total: number };
};

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------
function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function num(n: number | null | undefined): number {
  return n == null || Number.isNaN(n) ? 0 : n;
}

// A safe, unique-ish file slug from the aggregation name.
export function exportFileSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || "aggregation";
}

function qtyOrArea(it: ExportItem): string {
  if (it.length != null && it.width != null) {
    return `${it.length} × ${it.width} ${it.unit}`;
  }
  return `${it.quantity} ${it.unit}`;
}

// ===========================================================================
// PDF (print-ready HTML)
// ===========================================================================
export function buildAggregationHtml(data: AggregationExport): string {
  const summaryRows = data.boqs
    .map(
      (b) => `
      <tr>
        <td>${esc(b.title)}</td>
        <td class="mono">${esc(b.boq_number ?? "—")}</td>
        <td class="r">${formatINR(b.subtotal)}</td>
        <td class="r">${formatINR(b.total_gst)}</td>
        <td class="r b">${formatINR(b.grand_total)}</td>
      </tr>`,
    )
    .join("");

  const detailSections = data.boqs
    .map((b) => {
      const sections = b.sections
        .map((s) => {
          const items = s.items
            .map(
              (it) => `
            <tr>
              <td>${esc(it.item_name)}${
                it.item_code ? ` <span class="mut mono">(${esc(it.item_code)})</span>` : ""
              }</td>
              <td>${esc(qtyOrArea(it))}</td>
              <td class="r">${formatINR(it.architect_rate, true)}</td>
              <td class="r">${formatINR(it.amount)}</td>
              <td class="r">${it.gst_percent}%</td>
              <td class="r b">${formatINR(it.total_with_gst)}</td>
            </tr>`,
            )
            .join("");
          return `
          <h4>${esc(s.section_name)} <span class="mut">· ${esc(s.section_type)}</span></h4>
          <table class="items">
            <thead>
              <tr><th>Item</th><th>Qty / Area</th><th class="r">Rate</th><th class="r">Amount</th><th class="r">GST</th><th class="r">Total</th></tr>
            </thead>
            <tbody>${items || `<tr><td colspan="6" class="mut">No items.</td></tr>`}</tbody>
            <tfoot>
              <tr><td colspan="5" class="r b">Section total</td><td class="r b">${formatINR(s.section_total)}</td></tr>
            </tfoot>
          </table>`;
        })
        .join("");
      return `
      <section class="boq">
        <h3>${esc(b.title)} <span class="mut mono">${esc(b.boq_number ?? "")}</span></h3>
        ${sections || `<p class="mut">No sections.</p>`}
        <p class="boq-total">Grand total: <strong>${formatINR(b.grand_total)}</strong></p>
      </section>`;
    })
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${esc(data.aggregationName)} — ${esc(BRAND)}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #0f172a; margin: 0; padding: 32px; font-size: 12px; }
  .brand { display:flex; justify-content:space-between; align-items:flex-end; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 16px; }
  .brand .name { font-size: 16px; font-weight: 700; }
  .brand .meta { text-align: right; color:#475569; font-size: 11px; }
  h1 { font-size: 18px; margin: 4px 0 2px; }
  h3 { font-size: 14px; margin: 22px 0 8px; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; }
  h4 { font-size: 12px; margin: 14px 0 4px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 6px; }
  th, td { border: 1px solid #e2e8f0; padding: 5px 7px; text-align: left; vertical-align: top; }
  th { background: #f1f5f9; font-weight: 600; }
  .r { text-align: right; white-space: nowrap; }
  .b { font-weight: 700; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .mut { color: #94a3b8; font-weight: 400; }
  table.summary tfoot td { background:#f8fafc; }
  .boq-total { text-align: right; font-size: 13px; margin: 6px 0 4px; }
  .boq { page-break-inside: auto; }
  section.boq { page-break-before: always; }
  @media print { body { padding: 0; } section.boq { page-break-before: always; } }
</style>
</head>
<body>
  <div class="brand">
    <div class="name">${esc(BRAND)}</div>
    <div class="meta">
      Project: ${esc(data.projectName)}${data.projectCode ? ` (${esc(data.projectCode)})` : ""}<br/>
      Generated: ${esc(data.generatedAt)}
    </div>
  </div>

  <h1>${esc(data.aggregationName)}</h1>
  <p class="mut">Aggregated Bill of Quantities — ${data.boqs.length} BOQ(s)</p>

  <table class="summary">
    <thead>
      <tr><th>BOQ</th><th>Number</th><th class="r">Subtotal</th><th class="r">GST</th><th class="r">Grand total</th></tr>
    </thead>
    <tbody>${summaryRows || `<tr><td colspan="5" class="mut">No BOQs included.</td></tr>`}</tbody>
    <tfoot>
      <tr>
        <td colspan="2" class="b">Combined</td>
        <td class="r b">${formatINR(data.combined.subtotal)}</td>
        <td class="r b">${formatINR(data.combined.total_gst)}</td>
        <td class="r b">${formatINR(data.combined.grand_total)}</td>
      </tr>
    </tfoot>
  </table>

  ${detailSections}

  <script>window.onload = function () { try { window.print(); } catch (e) {} };</script>
</body>
</html>`;
}

// ===========================================================================
// Excel (SpreadsheetML 2003 XML)
// ===========================================================================
function xlCell(
  value: string | number,
  opts: { style?: string; type?: "String" | "Number" } = {},
): string {
  const type = opts.type ?? (typeof value === "number" ? "Number" : "String");
  const style = opts.style ? ` ss:StyleID="${opts.style}"` : "";
  const content = type === "Number" ? String(num(value as number)) : esc(String(value));
  return `<Cell${style}><Data ss:Type="${type}">${content}</Data></Cell>`;
}

function xlRow(cells: string[]): string {
  return `<Row>${cells.join("")}</Row>`;
}

// Worksheet names: max 31 chars, none of []:*?/\ and not blank. Disambiguate.
function sheetName(raw: string, used: Set<string>): string {
  let base = raw.replace(/[[\]:*?/\\]/g, " ").trim().slice(0, 28) || "Sheet";
  let name = base;
  let i = 2;
  while (used.has(name.toLowerCase())) {
    name = `${base.slice(0, 28)} ${i++}`;
  }
  used.add(name.toLowerCase());
  return name;
}

export function buildAggregationXls(data: AggregationExport): string {
  const used = new Set<string>();

  // ---- Summary sheet ----
  const summaryBody: string[] = [
    xlRow([xlCell(BRAND, { style: "title" })]),
    xlRow([
      xlCell(`Project: ${data.projectName}${data.projectCode ? ` (${data.projectCode})` : ""}`),
    ]),
    xlRow([xlCell(`Generated: ${data.generatedAt}`)]),
    xlRow([xlCell(data.aggregationName, { style: "h2" })]),
    xlRow([]),
    xlRow([
      xlCell("BOQ", { style: "hdr" }),
      xlCell("Number", { style: "hdr" }),
      xlCell("Subtotal", { style: "hdr" }),
      xlCell("GST", { style: "hdr" }),
      xlCell("Grand total", { style: "hdr" }),
    ]),
  ];
  for (const b of data.boqs) {
    summaryBody.push(
      xlRow([
        xlCell(b.title),
        xlCell(b.boq_number ?? "—"),
        xlCell(b.subtotal, { style: "money" }),
        xlCell(b.total_gst, { style: "money" }),
        xlCell(b.grand_total, { style: "moneyBold" }),
      ]),
    );
  }
  summaryBody.push(
    xlRow([
      xlCell("Combined", { style: "hdr" }),
      xlCell("", { style: "hdr" }),
      xlCell(data.combined.subtotal, { style: "moneyBold" }),
      xlCell(data.combined.total_gst, { style: "moneyBold" }),
      xlCell(data.combined.grand_total, { style: "moneyBold" }),
    ]),
  );

  const sheets: string[] = [
    `<Worksheet ss:Name="${esc(sheetName("Summary", used))}"><Table>${summaryBody.join("")}</Table></Worksheet>`,
  ];

  // ---- One sheet per BOQ ----
  for (const b of data.boqs) {
    const body: string[] = [
      xlRow([xlCell(b.title, { style: "h2" })]),
      xlRow([xlCell(`Number: ${b.boq_number ?? "—"}`)]),
      xlRow([]),
      xlRow([
        xlCell("Section", { style: "hdr" }),
        xlCell("Item", { style: "hdr" }),
        xlCell("Unit", { style: "hdr" }),
        xlCell("Qty", { style: "hdr" }),
        xlCell("Length", { style: "hdr" }),
        xlCell("Width", { style: "hdr" }),
        xlCell("Rate", { style: "hdr" }),
        xlCell("Amount", { style: "hdr" }),
        xlCell("GST %", { style: "hdr" }),
        xlCell("GST", { style: "hdr" }),
        xlCell("Total", { style: "hdr" }),
      ]),
    ];
    for (const s of b.sections) {
      for (const it of s.items) {
        body.push(
          xlRow([
            xlCell(s.section_name),
            xlCell(it.item_name),
            xlCell(it.unit),
            xlCell(it.quantity, { style: "qty" }),
            it.length == null ? xlCell("") : xlCell(it.length, { style: "qty" }),
            it.width == null ? xlCell("") : xlCell(it.width, { style: "qty" }),
            xlCell(it.architect_rate, { style: "money" }),
            xlCell(it.amount, { style: "money" }),
            xlCell(it.gst_percent, { type: "Number" }),
            xlCell(it.gst_amount, { style: "money" }),
            xlCell(it.total_with_gst, { style: "moneyBold" }),
          ]),
        );
      }
      // Section subtotal row.
      body.push(
        xlRow([
          xlCell(`${s.section_name} — total`, { style: "hdr" }),
          ...Array(9).fill(xlCell("", { style: "hdr" })),
          xlCell(s.section_total, { style: "moneyBold" }),
        ]),
      );
    }
    body.push(xlRow([]));
    body.push(
      xlRow([
        xlCell("Grand total", { style: "hdr" }),
        ...Array(9).fill(xlCell("", { style: "hdr" })),
        xlCell(b.grand_total, { style: "moneyBold" }),
      ]),
    );

    const label = b.boq_number ?? b.title;
    sheets.push(
      `<Worksheet ss:Name="${esc(sheetName(label, used))}"><Table>${body.join("")}</Table></Worksheet>`,
    );
  }

  return `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:html="http://www.w3.org/TR/REC-html40">
 <Styles>
  <Style ss:ID="Default" ss:Name="Normal"><Alignment ss:Vertical="Top"/></Style>
  <Style ss:ID="title"><Font ss:Bold="1" ss:Size="14"/></Style>
  <Style ss:ID="h2"><Font ss:Bold="1" ss:Size="12"/></Style>
  <Style ss:ID="hdr"><Font ss:Bold="1"/><Interior ss:Color="#E2E8F0" ss:Pattern="Solid"/></Style>
  <Style ss:ID="money"><NumberFormat ss:Format="#,##,##0.00"/></Style>
  <Style ss:ID="moneyBold"><Font ss:Bold="1"/><NumberFormat ss:Format="#,##,##0.00"/></Style>
  <Style ss:ID="qty"><NumberFormat ss:Format="#,##0.###"/></Style>
 </Styles>
 ${sheets.join("\n ")}
</Workbook>`;
}
