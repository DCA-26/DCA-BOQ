import { formatINR } from "@/lib/format";
import type { ComparisonMatrix, DeviationBand } from "@/lib/comparison";

// =============================================================================
// Comparison Matrix export builders (Step 13, CLAUDE.md §12). Pure data → string,
// dependency-free, mirroring the Step 9 aggregation exports:
//   • Excel — SpreadsheetML 2003 XML (.xls, application/vnd.ms-excel)
//   • PDF   — branded, print-optimised HTML that opens the print dialog on load
// Both branded "Design Consultant Architect (DCA)" (§9). The same deviation
// bands + L1 highlighting as the on-screen matrix.
// =============================================================================

const BRAND = "Design Consultant Architect (DCA)";

export type ComparisonExport = {
  tenderNumber: string | null;
  title: string;
  projectName: string | null;
  generatedAt: string; // pre-formatted DD MMM YYYY
  matrix: ComparisonMatrix;
};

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

export function exportFileSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || "comparison";
}

function devLabel(deviation: number | null): string {
  if (deviation == null) return "";
  return `${deviation > 0 ? "+" : ""}${deviation.toFixed(1)}%`;
}

// ===========================================================================
// PDF (print-ready HTML)
// ===========================================================================
const BAND_BG: Record<DeviationBand, string> = {
  green: "#ecfdf5",
  red: "#fef2f2",
  orange: "#fff7ed",
  neutral: "#ffffff",
};
const BAND_FG: Record<DeviationBand, string> = {
  green: "#047857",
  red: "#b91c1c",
  orange: "#c2410c",
  neutral: "#64748b",
};

export function buildComparisonHtml(data: ComparisonExport): string {
  const { contractors, rows, architectRefTotal, hasTie } = data.matrix;

  const headCols = contractors
    .map(
      (c) => `<th class="r${c.isL1 ? " l1" : ""}">${esc(c.name)}${
        c.isL1 ? ` <span class="badge">${c.isTie ? "L1 (Tie)" : "L1"}</span>` : ""
      }${c.company ? `<div class="mut">${esc(c.company)}</div>` : ""}</th>`,
    )
    .join("");

  let lastSection: string | null = null;
  const bodyRows = rows
    .map((row) => {
      const sectionHeader =
        row.sectionName !== lastSection
          ? `<tr class="section"><td colspan="${3 + contractors.length}">${esc(
              row.sectionName,
            )}</td></tr>`
          : "";
      lastSection = row.sectionName;

      const cells = row.cells
        .map((cell, i) => {
          const l1 = contractors[i]?.isL1;
          const bg = cell.band === "neutral" ? (l1 ? "#fffbeb" : "#ffffff") : BAND_BG[cell.band];
          const fg = BAND_FG[cell.band];
          return `<td class="r" style="background:${bg}">
            <div class="b">${cell.rate != null ? formatINR(cell.rate, true) : "—"}</div>
            ${cell.deviation != null ? `<div class="dev" style="color:${fg}">${devLabel(cell.deviation)}</div>` : ""}
          </td>`;
        })
        .join("");

      return `${sectionHeader}<tr>
        <td>${esc(row.itemName)}</td>
        <td class="r">${row.quantity} ${esc(row.unit)}</td>
        <td class="r">${formatINR(row.architectRate, true)}</td>
        ${cells}
      </tr>`;
    })
    .join("");

  const totalCols = contractors
    .map(
      (c) => `<td class="r b${c.isL1 ? " l1" : ""}">${formatINR(c.total)}</td>`,
    )
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Comparison matrix — ${esc(data.tenderNumber ?? data.title)} — ${esc(BRAND)}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color:#0f172a; margin:0; padding:32px; font-size:12px; }
  .brand { display:flex; justify-content:space-between; align-items:flex-end; border-bottom:2px solid #0f172a; padding-bottom:12px; margin-bottom:16px; }
  .brand .name { font-size:16px; font-weight:700; }
  .brand .meta { text-align:right; color:#475569; font-size:11px; }
  h1 { font-size:18px; margin:4px 0 2px; }
  table { width:100%; border-collapse:collapse; margin-top:12px; }
  th, td { border:1px solid #e2e8f0; padding:5px 7px; text-align:left; vertical-align:top; }
  th { background:#f1f5f9; font-weight:600; }
  th.l1 { background:#fde68a; }
  .r { text-align:right; white-space:nowrap; }
  .b { font-weight:700; }
  .dev { font-size:10px; margin-top:2px; }
  .mut { color:#94a3b8; font-weight:400; font-size:10px; }
  tr.section td { background:#f8fafc; font-weight:600; text-transform:uppercase; letter-spacing:.3px; color:#64748b; font-size:10px; }
  tfoot td { background:#f1f5f9; }
  tfoot td.l1 { background:#fde68a; }
  .badge { background:#047857; color:#fff; border-radius:4px; padding:1px 5px; font-size:9px; font-weight:700; }
  .legend { margin-top:10px; color:#475569; font-size:11px; }
  .legend span { margin-right:14px; }
  .sw { display:inline-block; width:10px; height:10px; border-radius:2px; vertical-align:middle; margin-right:3px; }
</style>
</head>
<body>
  <div class="brand">
    <div class="name">${esc(BRAND)}</div>
    <div class="meta">
      ${data.projectName ? `Project: ${esc(data.projectName)}<br/>` : ""}
      Generated: ${esc(data.generatedAt)}
    </div>
  </div>

  <h1>Comparison matrix</h1>
  <p class="mut">${esc(data.title)} · ${esc(data.tenderNumber ?? "—")} · ${contractors.length} submitted bid(s)</p>
  ${hasTie ? `<p style="color:#b45309">Two or more bids share the lowest total — L1 requires manual selection.</p>` : ""}

  <table>
    <thead>
      <tr>
        <th>Item</th>
        <th class="r">Qty</th>
        <th class="r">Architect rate</th>
        ${headCols}
      </tr>
    </thead>
    <tbody>${bodyRows || `<tr><td colspan="${3 + contractors.length}" class="mut">No items.</td></tr>`}</tbody>
    <tfoot>
      <tr>
        <td class="b">Grand total</td>
        <td></td>
        <td class="r b">${formatINR(architectRefTotal)}</td>
        ${totalCols}
      </tr>
    </tfoot>
  </table>

  <div class="legend">
    <span><span class="sw" style="background:#ecfdf5"></span>within ±5%</span>
    <span><span class="sw" style="background:#fef2f2"></span>over (&gt;+5%)</span>
    <span><span class="sw" style="background:#fff7ed"></span>low (&lt;−5%)</span>
    <span><span class="sw" style="background:#fde68a"></span>L1 (lowest total)</span>
  </div>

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

export function buildComparisonXls(data: ComparisonExport): string {
  const { contractors, rows, architectRefTotal } = data.matrix;

  const body: string[] = [
    xlRow([xlCell(BRAND, { style: "title" })]),
    xlRow([xlCell(`Comparison matrix — ${data.title}`, { style: "h2" })]),
    xlRow([
      xlCell(
        `${data.tenderNumber ?? "—"}${data.projectName ? ` · ${data.projectName}` : ""}`,
      ),
    ]),
    xlRow([xlCell(`Generated: ${data.generatedAt}`)]),
    xlRow([]),
  ];

  // Header: Item | Qty | Unit | Architect rate | [contractor rate, dev%] × N
  const header: string[] = [
    xlCell("Section", { style: "hdr" }),
    xlCell("Item", { style: "hdr" }),
    xlCell("Qty", { style: "hdr" }),
    xlCell("Unit", { style: "hdr" }),
    xlCell("Architect rate", { style: "hdr" }),
  ];
  for (const c of contractors) {
    header.push(
      xlCell(`${c.name}${c.isL1 ? (c.isTie ? " [L1 Tie]" : " [L1]") : ""}`, {
        style: c.isL1 ? "l1hdr" : "hdr",
      }),
      xlCell("Dev %", { style: c.isL1 ? "l1hdr" : "hdr" }),
    );
  }
  body.push(xlRow(header));

  for (const row of rows) {
    const cells: string[] = [
      xlCell(row.sectionName),
      xlCell(row.itemName),
      xlCell(row.quantity, { style: "qty" }),
      xlCell(row.unit),
      xlCell(row.architectRate, { style: "money" }),
    ];
    for (const cell of row.cells) {
      cells.push(
        cell.rate != null
          ? xlCell(cell.rate, { style: "money" })
          : xlCell(""),
        cell.deviation != null
          ? xlCell(devLabel(cell.deviation))
          : xlCell(""),
      );
    }
    body.push(xlRow(cells));
  }

  // Totals row.
  const totals: string[] = [
    xlCell("Grand total", { style: "hdr" }),
    xlCell("", { style: "hdr" }),
    xlCell("", { style: "hdr" }),
    xlCell("", { style: "hdr" }),
    xlCell(architectRefTotal, { style: "moneyBold" }),
  ];
  for (const c of contractors) {
    totals.push(
      xlCell(c.total, { style: c.isL1 ? "l1money" : "moneyBold" }),
      xlCell("", { style: "hdr" }),
    );
  }
  body.push(xlRow(totals));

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
  <Style ss:ID="l1hdr"><Font ss:Bold="1"/><Interior ss:Color="#FDE68A" ss:Pattern="Solid"/></Style>
  <Style ss:ID="money"><NumberFormat ss:Format="#,##,##0.00"/></Style>
  <Style ss:ID="moneyBold"><Font ss:Bold="1"/><NumberFormat ss:Format="#,##,##0.00"/></Style>
  <Style ss:ID="l1money"><Font ss:Bold="1"/><Interior ss:Color="#FDE68A" ss:Pattern="Solid"/><NumberFormat ss:Format="#,##,##0.00"/></Style>
  <Style ss:ID="qty"><NumberFormat ss:Format="#,##0.###"/></Style>
 </Styles>
 <Worksheet ss:Name="Comparison"><Table>${body.join("")}</Table></Worksheet>
</Workbook>`;
}
