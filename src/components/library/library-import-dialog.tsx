"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Dialog, DialogHeader, DialogFooter } from "@/components/ui/dialog";
import { formatINR } from "@/lib/format";
import {
  importLibraryItemSchema,
  IMPORT_HEADER_ALIASES,
  IMPORT_FIELDS,
  MAX_IMPORT_ROWS,
  type ImportField,
} from "@/lib/validations/library";
import { bulkImportLibraryItemsAction } from "@/app/(app)/library/actions";

// A single parsed spreadsheet row: the field-mapped values, plus the result of
// running the shared validator on them (so the preview shows exactly what the
// server will accept). `row` is the spreadsheet row number (header is row 1).
type ParsedRow = {
  row: number;
  mapped: Record<ImportField, unknown>;
  valid: boolean;
  error: string | null;
};

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, "");

// Map a raw spreadsheet record (keyed by its own header text) onto our fields
// using the shared alias table. Unknown columns are ignored.
function mapHeaders(raw: Record<string, unknown>): Record<ImportField, unknown> {
  const out = {} as Record<ImportField, unknown>;
  for (const f of IMPORT_FIELDS) out[f] = "";
  for (const [key, value] of Object.entries(raw)) {
    const field = IMPORT_HEADER_ALIASES[norm(key)];
    if (field) out[field] = typeof value === "string" ? value.trim() : value;
  }
  return out;
}

const isBlank = (m: Record<ImportField, unknown>) =>
  IMPORT_FIELDS.every((f) => {
    const v = m[f];
    return v === "" || v === null || v === undefined;
  });

export function LibraryImportDialog() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<{ inserted: number; failed: number } | null>(
    null,
  );

  const validRows = rows.filter((r) => r.valid);
  const invalidRows = rows.filter((r) => !r.valid);

  function resetAll() {
    setFileName(null);
    setRows([]);
    setError(null);
    setDone(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setDone(null);
    setRows([]);
    setFileName(file.name);
    setParsing(true);

    try {
      // Lazy-load the parser so the ~160 kB SheetJS bundle is only fetched when
      // someone actually imports a file — keeps the library page's first load light.
      const XLSX = await import("xlsx");
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      if (!sheet) {
        setError("That file has no sheets to read.");
        setParsing(false);
        return;
      }
      const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
        defval: "",
        raw: true,
      });

      const parsed: ParsedRow[] = [];
      json.forEach((raw, i) => {
        const mapped = mapHeaders(raw);
        if (isBlank(mapped)) return; // skip empty rows
        const result = importLibraryItemSchema.safeParse(mapped);
        parsed.push({
          row: i + 2, // +1 for header row, +1 for 1-based
          mapped,
          valid: result.success,
          error: result.success
            ? null
            : (result.error.issues[0]?.message ?? "Invalid row."),
        });
      });

      if (parsed.length === 0) {
        setError(
          "No data rows found. Make sure the first row has column headers (item_name, category, unit, standard_rate, gst_percent).",
        );
      } else if (parsed.length > MAX_IMPORT_ROWS) {
        setError(
          `That file has ${parsed.length} rows. Import up to ${MAX_IMPORT_ROWS} at a time.`,
        );
        setRows([]);
        setParsing(false);
        return;
      }
      setRows(parsed);
    } catch {
      setError("Couldn't read that file. Use a .xlsx, .xls or .csv file.");
    } finally {
      setParsing(false);
    }
  }

  async function handleImport() {
    if (validRows.length === 0) return;
    setSubmitting(true);
    setError(null);

    const result = await bulkImportLibraryItemsAction(
      validRows.map((r) => r.mapped),
    );

    setSubmitting(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    setDone({ inserted: result.inserted, failed: result.failed.length });
    setRows([]);
    setFileName(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    router.refresh();
  }

  async function downloadTemplate() {
    const XLSX = await import("xlsx");
    const sample = [
      {
        item_name: "Cement OPC 53 Grade",
        category: "Civil",
        sub_category: "Binder",
        unit: "Bag",
        standard_rate: 420,
        gst_percent: 28,
        description: "50 kg bag, IS 12269",
      },
      {
        item_name: "Vitrified Floor Tile 600x600",
        category: "Finishing",
        sub_category: "Flooring",
        unit: "Sqm",
        standard_rate: 85,
        gst_percent: 18,
        description: "",
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sample, { header: [...IMPORT_FIELDS] });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Library Items");
    XLSX.writeFile(wb, "boq-library-template.xlsx");
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Import Excel
      </Button>

      <Dialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) resetAll();
        }}
        className="max-w-2xl"
      >
        <DialogHeader
          title="Import library items"
          description="Upload an Excel (.xlsx) or CSV file. Each row becomes a catalogue item. Item codes are assigned automatically."
        />

        {error && (
          <Alert variant="destructive" className="mb-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {done && (
          <Alert variant="success" className="mb-4">
            <AlertDescription>
              Imported {done.inserted} item{done.inserted === 1 ? "" : "s"}.
              {done.failed > 0
                ? ` ${done.failed} row${done.failed === 1 ? "" : "s"} were skipped.`
                : ""}
            </AlertDescription>
          </Alert>
        )}

        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFile}
              disabled={parsing || submitting}
              className="block w-full text-sm text-muted-foreground file:mr-3 file:rounded-md file:border file:border-input file:bg-background file:px-3 file:py-1.5 file:text-sm file:font-medium hover:file:bg-accent disabled:opacity-50"
            />
          </div>

          <p className="text-xs text-muted-foreground">
            Required columns: <code>item_name</code>, <code>category</code>,{" "}
            <code>unit</code>, <code>standard_rate</code>,{" "}
            <code>gst_percent</code>. Optional: <code>sub_category</code>,{" "}
            <code>description</code>.{" "}
            <button
              type="button"
              onClick={downloadTemplate}
              className="font-medium text-primary underline-offset-2 hover:underline"
            >
              Download template
            </button>
          </p>

          {parsing && (
            <p className="text-sm text-muted-foreground">Reading file…</p>
          )}

          {rows.length > 0 && (
            <>
              <div className="flex flex-wrap gap-4 text-sm">
                <span className="font-medium text-foreground">
                  {fileName}
                </span>
                <span className="text-emerald-600 dark:text-emerald-400">
                  {validRows.length} ready
                </span>
                {invalidRows.length > 0 && (
                  <span className="text-destructive">
                    {invalidRows.length} with errors (will be skipped)
                  </span>
                )}
              </div>

              <div className="max-h-72 overflow-auto rounded-md border">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-muted/50">
                    <tr className="text-left text-muted-foreground">
                      <th className="px-3 py-2 font-medium">Row</th>
                      <th className="px-3 py-2 font-medium">Item</th>
                      <th className="px-3 py-2 font-medium">Category</th>
                      <th className="px-3 py-2 font-medium">Unit</th>
                      <th className="px-3 py-2 text-right font-medium">Rate</th>
                      <th className="px-3 py-2 text-right font-medium">GST</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const m = r.mapped;
                      const rate = Number(
                        String(m.standard_rate).replace(/[₹%,\s]/g, ""),
                      );
                      return (
                        <tr
                          key={r.row}
                          className={
                            "border-t " + (r.valid ? "" : "bg-destructive/5")
                          }
                        >
                          <td className="px-3 py-2 text-muted-foreground">
                            {r.row}
                          </td>
                          <td className="px-3 py-2">
                            {String(m.item_name || "—")}
                          </td>
                          <td className="px-3 py-2">
                            {String(m.category || "—")}
                          </td>
                          <td className="px-3 py-2">{String(m.unit || "—")}</td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {Number.isFinite(rate)
                              ? formatINR(rate, true)
                              : String(m.standard_rate || "—")}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {String(m.gst_percent || "—")}
                          </td>
                          <td className="px-3 py-2">
                            {r.valid ? (
                              <span className="text-emerald-600 dark:text-emerald-400">
                                Ready
                              </span>
                            ) : (
                              <span className="text-destructive">
                                {r.error}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setOpen(false);
              resetAll();
            }}
            disabled={submitting}
          >
            {done ? "Close" : "Cancel"}
          </Button>
          <Button
            type="button"
            onClick={handleImport}
            disabled={submitting || parsing || validRows.length === 0}
          >
            {submitting
              ? "Importing…"
              : validRows.length > 0
                ? `Import ${validRows.length} item${validRows.length === 1 ? "" : "s"}`
                : "Import"}
          </Button>
        </DialogFooter>
      </Dialog>
    </>
  );
}
