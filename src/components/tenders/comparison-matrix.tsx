import { formatINR } from "@/lib/format";
import type {
  ComparisonMatrix,
  DeviationBand,
  MatrixCell,
} from "@/lib/comparison";
import { Badge } from "@/components/ui/badge";

// Presentational comparison matrix (CLAUDE.md §12). Pure render — no state — so it
// stays a server component. Sr/Admin only (the page enforces the role gate). The
// L1 column is gold-highlighted; ties flag every joint-lowest column.

const BAND_CLASS: Record<DeviationBand, string> = {
  green: "bg-emerald-50 text-emerald-700",
  red: "bg-red-50 text-red-700",
  orange: "bg-orange-50 text-orange-700",
  neutral: "text-muted-foreground",
};

function Cell({ cell, l1 }: { cell: MatrixCell; l1: boolean }) {
  return (
    <td
      className={`border px-3 py-2 text-right align-top ${l1 ? "bg-amber-50/70" : ""}`}
    >
      <div className="font-medium">
        {cell.rate != null ? formatINR(cell.rate, true) : "—"}
      </div>
      {cell.deviation != null && (
        <div
          className={`mt-0.5 inline-block rounded px-1 text-[11px] ${BAND_CLASS[cell.band]}`}
        >
          {cell.deviation > 0 ? "+" : ""}
          {cell.deviation.toFixed(1)}%
        </div>
      )}
    </td>
  );
}

export function ComparisonMatrixTable({ matrix }: { matrix: ComparisonMatrix }) {
  const { contractors, rows, architectRefTotal, hasTie } = matrix;

  if (contractors.length === 0) {
    return (
      <div className="rounded-md border bg-muted/40 px-4 py-8 text-center text-sm text-muted-foreground">
        No submitted bids yet. The comparison matrix appears once contractors
        submit their bids.
      </div>
    );
  }

  // Track section boundaries to print a section header row once per section.
  let lastSection: string | null = null;

  return (
    <div className="space-y-3">
      {/* Legend */}
      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">Deviation vs architect rate:</span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-3 w-3 rounded bg-emerald-100" /> within ±5%
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-3 w-3 rounded bg-red-100" /> over (&gt;+5%)
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-3 w-3 rounded bg-orange-100" /> low (&lt;−5%)
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-3 w-3 rounded bg-amber-200" /> L1 (lowest total)
        </span>
      </div>

      {hasTie && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
          Two or more bids share the lowest total. Review the tied columns and
          select L1 manually.
        </div>
      )}

      <div className="overflow-x-auto rounded-md border">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="bg-muted/60">
              <th className="sticky left-0 z-10 border bg-muted/60 px-3 py-2 text-left font-semibold">
                Item
              </th>
              <th className="border px-3 py-2 text-right font-semibold">Qty</th>
              <th className="border px-3 py-2 text-right font-semibold">
                Architect rate
              </th>
              {contractors.map((c) => (
                <th
                  key={c.bidId}
                  className={`border px-3 py-2 text-right font-semibold ${
                    c.isL1 ? "bg-amber-100" : ""
                  }`}
                >
                  <div className="flex items-center justify-end gap-1">
                    <span className="truncate">{c.name}</span>
                    {c.isL1 && (
                      <Badge variant="success">
                        {c.isTie ? "L1 (Tie)" : "L1"}
                      </Badge>
                    )}
                  </div>
                  {c.company && (
                    <div className="text-[11px] font-normal text-muted-foreground">
                      {c.company}
                    </div>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const showSection = row.sectionName !== lastSection;
              lastSection = row.sectionName;
              return (
                <FragmentRow
                  key={row.itemId}
                  showSection={showSection}
                  sectionName={row.sectionName}
                  colSpan={3 + contractors.length}
                  row={row}
                  l1Flags={contractors.map((c) => c.isL1)}
                />
              );
            })}
          </tbody>
          <tfoot>
            <tr className="bg-muted/60 font-semibold">
              <td className="sticky left-0 z-10 border bg-muted/60 px-3 py-2 text-left">
                Grand total
              </td>
              <td className="border px-3 py-2" />
              <td className="border px-3 py-2 text-right">
                {formatINR(architectRefTotal)}
              </td>
              {contractors.map((c) => (
                <td
                  key={c.bidId}
                  className={`border px-3 py-2 text-right ${
                    c.isL1 ? "bg-amber-100" : ""
                  }`}
                >
                  {formatINR(c.total)}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>

      <p className="text-xs text-muted-foreground">
        Architect grand total is the reference (rate × qty). Contractor totals are
        their submitted bid totals. Award is the next step.
      </p>
    </div>
  );
}

// One item row, optionally preceded by a section header row.
function FragmentRow({
  showSection,
  sectionName,
  colSpan,
  row,
  l1Flags,
}: {
  showSection: boolean;
  sectionName: string;
  colSpan: number;
  row: ComparisonMatrix["rows"][number];
  l1Flags: boolean[];
}) {
  return (
    <>
      {showSection && (
        <tr className="bg-slate-100/70">
          <td
            colSpan={colSpan}
            className="border px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
          >
            {sectionName}
          </td>
        </tr>
      )}
      <tr>
        <td className="sticky left-0 z-10 border bg-background px-3 py-2 text-left">
          {row.itemName}
        </td>
        <td className="border px-3 py-2 text-right whitespace-nowrap">
          {row.quantity} {row.unit}
        </td>
        <td className="border px-3 py-2 text-right">
          {formatINR(row.architectRate, true)}
        </td>
        {row.cells.map((cell, i) => (
          <Cell key={i} cell={cell} l1={l1Flags[i]} />
        ))}
      </tr>
    </>
  );
}
