import { formatINR } from "@/lib/format";

// =============================================================================
// Award / Letter of Intent export builders (Step 14, CLAUDE.md §8 "award emails":
// LOI + rates PDF to L1). Pure data → string, dependency-free, mirroring the
// Step 9 / Step 13 exports:
//   • PDF   — branded, print-optimised HTML LOI with the awarded rate schedule
//   • Excel — SpreadsheetML 2003 XML rate schedule (.xls)
// Both branded "Design Consultant Architect (DCA)" (§9). The rates shown are the
// AWARDED contractor's own quoted rates (no other party's figures), so this is
// safe to hand to the L1 contractor.
// =============================================================================

const BRAND = "Design Consultant Architect (DCA)";

export type AwardLineItem = {
  sectionName: string;
  itemName: string;
  unit: string;
  quantity: number;
  rate: number; // quoted_rate
  amount: number; // quoted_amount (DB-maintained = rate × quantity)
};

export type LoiExport = {
  tenderNumber: string | null;
  tenderTitle: string;
  projectName: string | null;
  contractorName: string;
  contractorCompany: string | null;
  awardedTotal: number;
  generatedAt: string; // pre-formatted DD MMM YYYY
  items: AwardLineItem[];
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

export function awardFileSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || "tender";
}

// ===========================================================================
// PDF — branded Letter of Intent (print-ready HTML)
// ===========================================================================
export function buildLoiHtml(data: LoiExport): string {
  const ref = data.tenderNumber ?? data.tenderTitle;
  const to = data.contractorCompany
    ? `${data.contractorName} · ${data.contractorCompany}`
    : data.contractorName;

  let lastSection: string | null = null;
  const bodyRows = data.items
    .map((it) => {
      const sectionHeader =
        it.sectionName !== lastSection
          ? `<tr class="section"><td colspan="5">${esc(it.sectionName)}</td></tr>`
          : "";
      lastSection = it.sectionName;
      return `${sectionHeader}<tr>
        <td>${esc(it.itemName)}</td>
        <td class="r">${it.quantity}</td>
        <td>${esc(it.unit)}</td>
        <td class="r">${formatINR(it.rate, true)}</td>
        <td class="r">${formatINR(it.amount, true)}</td>
      </tr>`;
    })
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Letter of Intent — ${esc(ref)} — ${esc(BRAND)}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color:#0f172a; margin:0; padding:40px; font-size:13px; line-height:1.6; }
  .brand { display:flex; justify-content:space-between; align-items:flex-end; border-bottom:2px solid #0f172a; padding-bottom:12px; margin-bottom:24px; }
  .brand .name { font-size:17px; font-weight:700; }
  .brand .meta { text-align:right; color:#475569; font-size:11px; }
  h1 { font-size:20px; margin:0 0 4px; letter-spacing:.3px; }
  .sub { color:#64748b; font-size:12px; margin:0 0 20px; }
  .to { margin:0 0 16px; }
  .to .lbl { color:#64748b; font-size:11px; text-transform:uppercase; letter-spacing:.4px; }
  p { margin:0 0 12px; }
  table { width:100%; border-collapse:collapse; margin:16px 0 8px; font-size:12px; }
  th, td { border:1px solid #e2e8f0; padding:6px 8px; text-align:left; vertical-align:top; }
  th { background:#f1f5f9; font-weight:600; }
  .r { text-align:right; white-space:nowrap; }
  tr.section td { background:#f8fafc; font-weight:600; text-transform:uppercase; letter-spacing:.3px; color:#64748b; font-size:10px; }
  tfoot td { background:#f1f5f9; font-weight:700; }
  .total { font-size:15px; }
  .sign { margin-top:48px; display:flex; justify-content:space-between; }
  .sign div { width:45%; }
  .sign .line { border-top:1px solid #94a3b8; margin-top:40px; padding-top:6px; color:#475569; font-size:11px; }
  .mut { color:#94a3b8; }
</style>
</head>
<body>
  <div class="brand">
    <div class="name">${esc(BRAND)}</div>
    <div class="meta">
      ${data.projectName ? `Project: ${esc(data.projectName)}<br/>` : ""}
      Date: ${esc(data.generatedAt)}
    </div>
  </div>

  <h1>Letter of Intent</h1>
  <p class="sub">${esc(data.tenderTitle)} · ${esc(data.tenderNumber ?? "—")}</p>

  <div class="to">
    <div class="lbl">To</div>
    <div><strong>${esc(to)}</strong></div>
  </div>

  <p>Dear ${esc(data.contractorName)},</p>
  <p>
    We are pleased to inform you that, following evaluation of all bids received
    for the above tender${data.projectName ? ` for <strong>${esc(data.projectName)}</strong>` : ""},
    your bid has been accepted as the lowest qualified bid (L1).
  </p>
  <p>
    This Letter of Intent confirms our intention to award you the works at the
    rates set out in the schedule below, for a total awarded value of
    <strong>${formatINR(data.awardedTotal)}</strong>. A formal contract /
    work order will follow. This letter does not by itself constitute a binding
    contract.
  </p>

  <table>
    <thead>
      <tr>
        <th>Item</th>
        <th class="r">Qty</th>
        <th>Unit</th>
        <th class="r">Rate</th>
        <th class="r">Amount</th>
      </tr>
    </thead>
    <tbody>${bodyRows || `<tr><td colspan="5" class="mut">No items.</td></tr>`}</tbody>
    <tfoot>
      <tr>
        <td colspan="4" class="r">Total awarded value</td>
        <td class="r total">${formatINR(data.awardedTotal)}</td>
      </tr>
    </tfoot>
  </table>

  <div class="sign">
    <div>
      <div class="line">For ${esc(BRAND)}<br/>Authorised signatory</div>
    </div>
    <div>
      <div class="line">Accepted — ${esc(data.contractorName)}<br/>Signature &amp; date</div>
    </div>
  </div>

  <script>window.onload = function () { try { window.print(); } catch (e) {} };</script>
</body>
</html>`;
}

// ===========================================================================
// Excel (SpreadsheetML 2003 XML) — awarded rate schedule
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

export function buildLoiXls(data: LoiExport): string {
  const body: string[] = [
    xlRow([xlCell(BRAND, { style: "title" })]),
    xlRow([xlCell(`Letter of Intent — awarded rate schedule`, { style: "h2" })]),
    xlRow([xlCell(`${data.tenderTitle} · ${data.tenderNumber ?? "—"}`)]),
    xlRow([
      xlCell(
        `Awarded to: ${data.contractorName}${data.contractorCompany ? ` · ${data.contractorCompany}` : ""}`,
      ),
    ]),
    xlRow([
      xlCell(
        `${data.projectName ? `Project: ${data.projectName} · ` : ""}Generated: ${data.generatedAt}`,
      ),
    ]),
    xlRow([]),
    xlRow([
      xlCell("Section", { style: "hdr" }),
      xlCell("Item", { style: "hdr" }),
      xlCell("Qty", { style: "hdr" }),
      xlCell("Unit", { style: "hdr" }),
      xlCell("Rate", { style: "hdr" }),
      xlCell("Amount", { style: "hdr" }),
    ]),
  ];

  for (const it of data.items) {
    body.push(
      xlRow([
        xlCell(it.sectionName),
        xlCell(it.itemName),
        xlCell(it.quantity, { style: "qty" }),
        xlCell(it.unit),
        xlCell(it.rate, { style: "money" }),
        xlCell(it.amount, { style: "money" }),
      ]),
    );
  }

  body.push(
    xlRow([
      xlCell("Total awarded value", { style: "hdr" }),
      xlCell("", { style: "hdr" }),
      xlCell("", { style: "hdr" }),
      xlCell("", { style: "hdr" }),
      xlCell("", { style: "hdr" }),
      xlCell(data.awardedTotal, { style: "moneyBold" }),
    ]),
  );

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
 <Worksheet ss:Name="Award"><Table>${body.join("")}</Table></Worksheet>
</Workbook>`;
}
