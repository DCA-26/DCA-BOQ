"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BookmarkCheck,
  ChevronDown,
  Plus,
  RefreshCw,
  Save,
  Settings2,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { formatINR } from "@/lib/format";
import { lineItemAmounts } from "@/lib/calc";
import {
  SECTION_TYPES,
  GST_PERCENTS,
  COMMON_UNITS,
  BOQ_STATUS_LABELS,
  isAreaSection,
  type SectionType,
  type BoqStatus,
} from "@/lib/validations/boq";
import type { Boq, BoqItem, BoqSection, MaterialLibraryItem } from "@/types/database";
import {
  addItemAction,
  addSectionAction,
  deleteItemAction,
  deleteSectionAction,
  saveBoqAction,
} from "@/app/(app)/boqs/actions";
import { LibraryImportDialog } from "@/components/boqs/library-import-dialog";
import { SaveToLibraryDialog } from "@/components/boqs/save-to-library-dialog";

const AUTOSAVE_MS = 30_000;

// Borderless cell control — sits flush in the spreadsheet grid, lifts to a soft
// focus ring while editing. twMerge lets these win over the base Input/Select.
const CELL =
  "h-9 w-full min-w-0 rounded-md border-0 bg-transparent px-2 shadow-none focus-visible:bg-background focus-visible:ring-1 focus-visible:ring-ring/40";

type BadgeVariant = "default" | "secondary" | "success" | "muted" | "destructive";

const STATUS_VARIANT: Record<BoqStatus, BadgeVariant> = {
  draft: "muted",
  pending_sr_review: "destructive",
  revision_required: "destructive",
  sr_approved: "default",
  client_review: "default",
  client_revision: "destructive",
  client_approved: "success",
};

// Numeric fields are held as strings so partial typing ("12.") works; they're
// parsed for the live preview and coerced server-side on save.
type EditItem = {
  id: string;
  section_id: string;
  item_name: string;
  unit: string;
  quantity: string;
  architect_rate: string;
  gst_percent: number;
  length: string; // "" = null
  width: string; // "" = null
  short_description: string;
  detailed_description: string;
  remarks: string;
  library_item_id: string | null;
  item_code: string | null;
};

type EditSection = {
  id: string;
  section_type: SectionType;
  section_name: string;
};

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const s = (v: number | null | undefined) => (v == null ? "" : String(v));

function toEditItem(i: BoqItem): EditItem {
  return {
    id: i.id,
    section_id: i.section_id,
    item_name: i.item_name,
    unit: i.unit,
    quantity: s(i.quantity),
    architect_rate: s(i.architect_rate),
    gst_percent: i.gst_percent,
    length: s(i.length),
    width: s(i.width),
    short_description: i.short_description ?? "",
    detailed_description: i.detailed_description ?? "",
    remarks: i.remarks ?? "",
    library_item_id: i.library_item_id,
    item_code: i.item_code,
  };
}

// Live preview math — delegates to the canonical §6 engine (src/lib/calc.ts) so
// the on-screen preview is guaranteed identical to the DB generated columns.
function calc(it: EditItem) {
  const parseDim = (v: string) => (v.trim() === "" ? null : Number(v) || 0);
  const { amount, gstAmount, totalWithGst } = lineItemAmounts({
    quantity: Number(it.quantity) || 0,
    rate: Number(it.architect_rate) || 0,
    gstPercent: Number(it.gst_percent) || 0,
    length: parseDim(it.length),
    width: parseDim(it.width),
  });
  return { amount, gst: gstAmount, total: totalWithGst };
}

type SaveState = "idle" | "saving" | "saved" | "error";

export function BoqEditor({
  boq,
  initialSections,
  initialItems,
  libraryItems,
  canEdit,
}: {
  boq: Boq;
  initialSections: BoqSection[];
  initialItems: BoqItem[];
  libraryItems: MaterialLibraryItem[];
  canEdit: boolean;
}) {
  const router = useRouter();

  const [title, setTitle] = useState(boq.title);
  const [description, setDescription] = useState(boq.description ?? "");
  const [clientName, setClientName] = useState(boq.client_name ?? "");
  const [clientEmail, setClientEmail] = useState(boq.client_email ?? "");
  const [terms, setTerms] = useState(boq.terms_conditions ?? "");
  const [validityDays, setValidityDays] = useState(s(boq.validity_days));

  const [sections, setSections] = useState<EditSection[]>(
    [...initialSections]
      .sort((a, b) => a.display_order - b.display_order)
      .map((x) => ({
        id: x.id,
        section_type: x.section_type as SectionType,
        section_name: x.section_name,
      })),
  );
  const [items, setItems] = useState<EditItem[]>(
    [...initialItems]
      .sort((a, b) => a.display_order - b.display_order)
      .map(toEditItem),
  );

  const [dirty, setDirty] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false); // structural op in flight
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  function toggle(set: Set<string>, id: string) {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  }

  // Refs so the autosave timer / beforeunload always read the latest values.
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const savingRef = useRef(false);
  const latest = useRef({
    title,
    description,
    clientName,
    clientEmail,
    terms,
    validityDays,
    sections,
    items,
  });
  latest.current = {
    title,
    description,
    clientName,
    clientEmail,
    terms,
    validityDays,
    sections,
    items,
  };

  function markDirty() {
    setDirty(true);
    setSaveState("idle");
  }

  function patchItem(id: string, patch: Partial<EditItem>) {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
    markDirty();
  }

  // After a manual row is saved into the library, link the BOQ row to the new
  // catalogue entry. The library item is independent — editing the BOQ row later
  // never changes it; the link just records provenance and hides the (now
  // redundant) "Save to Library" action. Persisted on the next save/autosave.
  function linkItemToLibrary(
    id: string,
    libraryItemId: string,
    itemCode: string | null,
  ) {
    patchItem(id, { library_item_id: libraryItemId, item_code: itemCode });
  }

  function patchSection(id: string, patch: Partial<EditSection>) {
    setSections((prev) =>
      prev.map((sec) => (sec.id === id ? { ...sec, ...patch } : sec)),
    );
    markDirty();
  }

  const buildPayload = useCallback(() => {
    const l = latest.current;
    const orderById = new Map<string, number>();
    // display_order = position within its own section.
    const perSection: Record<string, number> = {};
    for (const it of l.items) {
      const n = perSection[it.section_id] ?? 0;
      orderById.set(it.id, n);
      perSection[it.section_id] = n + 1;
    }
    return {
      boq_id: boq.id,
      header: {
        title: l.title,
        description: l.description,
        client_name: l.clientName,
        client_email: l.clientEmail,
        terms_conditions: l.terms,
        validity_days: l.validityDays,
      },
      sections: l.sections.map((sec, idx) => ({
        id: sec.id,
        section_type: sec.section_type,
        section_name: sec.section_name,
        display_order: idx,
      })),
      items: l.items.map((it) => ({
        id: it.id,
        section_id: it.section_id,
        item_name: it.item_name,
        unit: it.unit,
        quantity: it.quantity === "" ? 0 : it.quantity,
        architect_rate: it.architect_rate === "" ? 0 : it.architect_rate,
        gst_percent: it.gst_percent,
        length: it.length,
        width: it.width,
        short_description: it.short_description,
        detailed_description: it.detailed_description,
        remarks: it.remarks,
        library_item_id: it.library_item_id,
        item_code: it.item_code,
        display_order: orderById.get(it.id) ?? 0,
      })),
    };
  }, [boq.id]);

  const save = useCallback(async () => {
    if (savingRef.current || !canEdit) return;
    savingRef.current = true;
    setSaveState("saving");
    setError(null);

    const result = await saveBoqAction(buildPayload());

    savingRef.current = false;
    if (!result.ok) {
      setSaveState("error");
      setError(result.error);
      return;
    }
    setDirty(false);
    setSaveState("saved");
  }, [buildPayload, canEdit]);

  // Autosave every 30s while there are unsaved changes.
  useEffect(() => {
    if (!canEdit) return;
    const t = setInterval(() => {
      if (dirtyRef.current && !savingRef.current) void save();
    }, AUTOSAVE_MS);
    return () => clearInterval(t);
  }, [canEdit, save]);

  // Warn before leaving with unsaved edits.
  useEffect(() => {
    function handler(e: BeforeUnloadEvent) {
      if (dirtyRef.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    }
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, []);

  // ---- structural ops (persist immediately, return real rows) -------------
  async function addSection() {
    setError(null);
    setBusy(true);
    const result = await addSectionAction({
      boq_id: boq.id,
      section_type: "Civil",
      section_name: "New section",
      display_order: sections.length,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setSections((prev) => [
      ...prev,
      {
        id: result.section.id,
        section_type: result.section.section_type as SectionType,
        section_name: result.section.section_name,
      },
    ]);
  }

  async function removeSection(id: string) {
    setError(null);
    setBusy(true);
    const result = await deleteSectionAction({ id, boq_id: boq.id });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setSections((prev) => prev.filter((sec) => sec.id !== id));
    setItems((prev) => prev.filter((it) => it.section_id !== id));
  }

  async function addItem(sectionId: string) {
    setError(null);
    setBusy(true);
    const result = await addItemAction({
      boq_id: boq.id,
      section_id: sectionId,
      item_name: "New item",
      unit: "Nos",
      quantity: 1,
      architect_rate: 0,
      gst_percent: 18,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setItems((prev) => [...prev, toEditItem(result.item)]);
  }

  async function importItem(
    sectionId: string,
    lib: MaterialLibraryItem,
  ): Promise<boolean> {
    setError(null);
    const result = await addItemAction({
      boq_id: boq.id,
      section_id: sectionId,
      item_name: lib.item_name,
      unit: lib.unit,
      quantity: 1,
      architect_rate: lib.standard_rate,
      gst_percent: lib.gst_percent,
      library_item_id: lib.id,
      item_code: lib.item_code,
      short_description: lib.description ?? undefined,
    });
    if (!result.ok) {
      setError(result.error);
      return false;
    }
    setItems((prev) => [...prev, toEditItem(result.item)]);
    return true;
  }

  async function removeItem(id: string) {
    setError(null);
    setBusy(true);
    const result = await deleteItemAction({ id, boq_id: boq.id });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setItems((prev) => prev.filter((it) => it.id !== id));
  }

  // ---- live totals ---------------------------------------------------------
  const totals = useMemo(() => {
    let subtotal = 0;
    let gst = 0;
    const perSection: Record<string, number> = {};
    for (const it of items) {
      const c = calc(it);
      subtotal += c.amount;
      gst += c.gst;
      perSection[it.section_id] = (perSection[it.section_id] ?? 0) + c.total;
    }
    return {
      subtotal: round2(subtotal),
      gst: round2(gst),
      grand: round2(subtotal + gst),
      perSection,
    };
  }, [items]);

  const itemsBySection = useMemo(() => {
    const map: Record<string, EditItem[]> = {};
    for (const it of items) {
      (map[it.section_id] ??= []).push(it);
    }
    return map;
  }, [items]);

  const status = boq.status as BoqStatus;
  const version = boq.revision_count + 1;

  const saveLabel =
    saveState === "saving"
      ? "Saving…"
      : saveState === "error"
        ? "Save failed"
        : dirty
          ? "Unsaved changes"
          : "All changes saved";

  return (
    <div className="space-y-4 pb-8">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* ---- Header: identity + save + live totals ---- */}
      <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3 p-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-lg font-semibold tracking-tight">
                {title || "Untitled BOQ"}
              </h2>
              <Badge variant={STATUS_VARIANT[status]}>
                {BOQ_STATUS_LABELS[status]}
              </Badge>
              <span className="text-xs font-medium text-muted-foreground">
                v{version}
              </span>
            </div>
            <p className="mt-0.5 font-mono text-xs text-muted-foreground">
              {boq.boq_number ?? "—"}
              <span className="font-sans">
                {" · "}
                {sections.length} section{sections.length === 1 ? "" : "s"} ·{" "}
                {items.length} item{items.length === 1 ? "" : "s"}
              </span>
            </p>
          </div>

          <div className="flex items-center gap-3">
            <span
              className={cn(
                "hidden text-xs sm:inline",
                saveState === "error"
                  ? "text-destructive"
                  : "text-muted-foreground",
              )}
            >
              {saveLabel}
            </span>
            {canEdit ? (
              <Button
                type="button"
                onClick={() => void save()}
                disabled={saveState === "saving" || !dirty}
              >
                <Save className="mr-1.5 h-4 w-4" />
                {saveState === "saving" ? "Saving…" : "Save Changes"}
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                onClick={() => router.refresh()}
              >
                <RefreshCw className="mr-1.5 h-4 w-4" />
                Refresh
              </Button>
            )}
          </div>
        </div>

        {/* totals strip */}
        <div className="grid grid-cols-1 divide-y border-t bg-muted/30 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <TotalCell label="Sub Total" value={formatINR(totals.subtotal, true)} />
          <TotalCell label="Total GST" value={formatINR(totals.gst, true)} />
          <TotalCell
            label="Grand Total"
            value={formatINR(totals.grand, true)}
            accent
          />
        </div>
      </div>

      {/* ---- Collapsible BOQ details (title, client, terms…) ---- */}
      <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
        <button
          type="button"
          onClick={() => setDetailsOpen((o) => !o)}
          className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm font-medium hover:bg-muted/40"
        >
          <Settings2 className="h-4 w-4 text-muted-foreground" />
          BOQ details
          <ChevronDown
            className={cn(
              "ml-auto h-4 w-4 text-muted-foreground transition-transform",
              detailsOpen ? "" : "-rotate-90",
            )}
          />
        </button>
        {detailsOpen && (
          <div className="space-y-3 border-t p-4">
            <div className="space-y-2">
              <Label htmlFor="boq_title">Title</Label>
              <Input
                id="boq_title"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  markDirty();
                }}
                disabled={!canEdit}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="boq_desc">Description</Label>
              <Textarea
                id="boq_desc"
                rows={2}
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  markDirty();
                }}
                disabled={!canEdit}
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="boq_client_name">Client name</Label>
                <Input
                  id="boq_client_name"
                  value={clientName}
                  onChange={(e) => {
                    setClientName(e.target.value);
                    markDirty();
                  }}
                  disabled={!canEdit}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="boq_client_email">Client email</Label>
                <Input
                  id="boq_client_email"
                  type="email"
                  value={clientEmail}
                  onChange={(e) => {
                    setClientEmail(e.target.value);
                    markDirty();
                  }}
                  disabled={!canEdit}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_180px]">
              <div className="space-y-2">
                <Label htmlFor="boq_terms">Terms &amp; conditions</Label>
                <Textarea
                  id="boq_terms"
                  rows={2}
                  value={terms}
                  onChange={(e) => {
                    setTerms(e.target.value);
                    markDirty();
                  }}
                  disabled={!canEdit}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="boq_validity">Validity (days)</Label>
                <Input
                  id="boq_validity"
                  type="number"
                  min="1"
                  step="1"
                  inputMode="numeric"
                  value={validityDays}
                  onChange={(e) => {
                    setValidityDays(e.target.value);
                    markDirty();
                  }}
                  disabled={!canEdit}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ---- sections ---- */}
      {sections.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-card py-12 text-center text-sm text-muted-foreground">
          No sections yet.
          {canEdit ? " Add a section below to start building this BOQ." : ""}
        </div>
      ) : (
        sections.map((sec) => {
          const secItems = itemsBySection[sec.id] ?? [];
          const area = isAreaSection(sec.section_type);
          const isCollapsed = collapsed.has(sec.id);
          return (
            <div
              key={sec.id}
              className="overflow-hidden rounded-xl border bg-card shadow-sm"
            >
              {/* dark section header */}
              <div className="flex items-center gap-2 bg-slate-900 px-3 py-2.5 text-white dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setCollapsed((s) => toggle(s, sec.id))}
                  className="rounded p-0.5 text-white/70 hover:bg-white/10 hover:text-white"
                  aria-label={isCollapsed ? "Expand section" : "Collapse section"}
                >
                  <ChevronDown
                    className={cn(
                      "h-4 w-4 transition-transform",
                      isCollapsed ? "-rotate-90" : "",
                    )}
                  />
                </button>
                <input
                  value={sec.section_name}
                  onChange={(e) =>
                    patchSection(sec.id, { section_name: e.target.value })
                  }
                  disabled={!canEdit}
                  placeholder="Section name"
                  className="w-32 min-w-0 rounded border-0 bg-transparent px-1.5 py-1 text-sm font-semibold text-white placeholder:text-white/40 focus:bg-white/10 focus:outline-none disabled:opacity-100 sm:w-48"
                />
                {canEdit ? (
                  <select
                    value={sec.section_type}
                    onChange={(e) =>
                      patchSection(sec.id, {
                        section_type: e.target.value as SectionType,
                      })
                    }
                    className="rounded border-0 bg-white/10 px-1.5 py-1 text-xs text-white focus:outline-none focus:ring-1 focus:ring-white/40"
                  >
                    {SECTION_TYPES.map((t) => (
                      <option key={t} value={t} className="text-foreground">
                        {t}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="rounded bg-white/10 px-1.5 py-0.5 text-xs">
                    {sec.section_type}
                  </span>
                )}
                <span className="hidden text-xs text-white/50 sm:inline">
                  ({secItems.length} item{secItems.length === 1 ? "" : "s"})
                </span>
                <div className="ml-auto flex items-center gap-2">
                  <span className="text-sm font-semibold tabular-nums">
                    {formatINR(totals.perSection[sec.id] ?? 0, true)}
                  </span>
                </div>
              </div>

              {!isCollapsed && (
                <>
                  {/* spreadsheet */}
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-sm">
                      <thead>
                        <tr className="border-b bg-muted/40 text-left text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                          <th className="px-3 py-2 font-medium">Item name</th>
                          <th className="px-2 py-2 font-medium">Description</th>
                          <th className="px-2 py-2 font-medium">Unit</th>
                          <th className="px-2 py-2 font-medium">
                            {area ? "L × W" : "Qty"}
                          </th>
                          <th className="px-2 py-2 font-medium">Rate</th>
                          <th className="px-2 py-2 font-medium">GST%</th>
                          <th className="px-2 py-2 text-right font-medium">
                            Amount
                          </th>
                          <th className="px-2 py-2 text-right font-medium">GST</th>
                          <th className="px-3 py-2 text-right font-medium">
                            Total
                          </th>
                          {canEdit && <th className="w-16 px-2 py-2" />}
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {secItems.length === 0 ? (
                          <tr>
                            <td
                              colSpan={canEdit ? 10 : 9}
                              className="px-3 py-8 text-center text-sm text-muted-foreground"
                            >
                              No items in this section yet.
                            </td>
                          </tr>
                        ) : (
                          secItems.map((it) => {
                            const c = calc(it);
                            const isOpen = expanded.has(it.id);
                            return (
                              <ItemRow
                                key={it.id}
                                it={it}
                                area={area}
                                sectionType={sec.section_type}
                                amount={c.amount}
                                gst={c.gst}
                                total={c.total}
                                isOpen={isOpen}
                                canEdit={canEdit}
                                busy={busy}
                                onToggle={() =>
                                  setExpanded((s) => toggle(s, it.id))
                                }
                                onPatch={(patch) => patchItem(it.id, patch)}
                                onRemove={() => removeItem(it.id)}
                                onLinkLibrary={(libId, code) =>
                                  linkItemToLibrary(it.id, libId, code)
                                }
                              />
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* section footer actions */}
                  {canEdit && (
                    <div className="flex flex-wrap items-center gap-2 border-t bg-muted/20 px-3 py-2.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => addItem(sec.id)}
                        disabled={busy}
                      >
                        <Plus className="mr-1.5 h-4 w-4" />
                        Add Item
                      </Button>
                      <LibraryImportDialog
                        items={libraryItems}
                        onImport={(lib) => importItem(sec.id, lib)}
                        disabled={busy}
                        label="From Library"
                        triggerClassName="border-primary/40 text-primary hover:bg-primary/10 hover:text-primary"
                      />
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })
      )}

      {canEdit && sections.length === 0 && (
        <button
          type="button"
          onClick={addSection}
          disabled={busy}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed py-3.5 text-sm font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:bg-primary/5 hover:text-primary disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          Add Section
        </button>
      )}

      <datalist id="boq-units">
        {COMMON_UNITS.map((u) => (
          <option key={u} value={u} />
        ))}
      </datalist>
    </div>
  );
}

function TotalCell({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div className="px-4 py-2.5">
      <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </div>
      <div
        className={cn(
          "mt-0.5 tabular-nums",
          accent
            ? "text-lg font-bold text-primary"
            : "text-base font-semibold text-foreground",
        )}
      >
        {value}
      </div>
    </div>
  );
}

function ItemRow({
  it,
  area,
  sectionType,
  amount,
  gst,
  total,
  isOpen,
  canEdit,
  busy,
  onToggle,
  onPatch,
  onRemove,
  onLinkLibrary,
}: {
  it: EditItem;
  area: boolean;
  sectionType: string;
  amount: number;
  gst: number;
  total: number;
  isOpen: boolean;
  canEdit: boolean;
  busy: boolean;
  onToggle: () => void;
  onPatch: (patch: Partial<EditItem>) => void;
  onRemove: () => void;
  onLinkLibrary: (libraryItemId: string, itemCode: string | null) => void;
}) {
  return (
    <>
      <tr className="group align-top hover:bg-muted/20">
        {/* item name + expand toggle + code */}
        <td className="px-2 py-1.5">
          <div className="flex items-start gap-1">
            <button
              type="button"
              onClick={onToggle}
              className="mt-2 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label={isOpen ? "Hide details" : "Show details"}
            >
              <ChevronDown
                className={cn(
                  "h-3.5 w-3.5 transition-transform",
                  isOpen ? "" : "-rotate-90",
                )}
              />
            </button>
            <div className="min-w-0 flex-1">
              <Input
                value={it.item_name}
                onChange={(e) => onPatch({ item_name: e.target.value })}
                placeholder="Item name"
                disabled={!canEdit}
                className={cn(CELL, "min-w-[180px] font-medium")}
              />
              {it.item_code && (
                <p className="px-2 font-mono text-[11px] text-muted-foreground">
                  {it.item_code}
                </p>
              )}
            </div>
          </div>
        </td>

        {/* short description */}
        <td className="px-1 py-1.5">
          <Input
            value={it.short_description}
            onChange={(e) => onPatch({ short_description: e.target.value })}
            placeholder="Description"
            disabled={!canEdit}
            className={cn(CELL, "min-w-[160px]")}
          />
        </td>

        {/* unit */}
        <td className="px-1 py-1.5">
          <Input
            value={it.unit}
            onChange={(e) => onPatch({ unit: e.target.value })}
            list="boq-units"
            disabled={!canEdit}
            className={cn(CELL, "w-[84px]")}
          />
        </td>

        {/* qty OR length × width */}
        <td className="px-1 py-1.5">
          {area ? (
            <div className="flex items-center gap-1">
              <Input
                type="number"
                min="0"
                step="0.001"
                inputMode="decimal"
                value={it.length}
                onChange={(e) => onPatch({ length: e.target.value })}
                placeholder="L"
                disabled={!canEdit}
                className={cn(CELL, "w-[56px] text-right")}
              />
              <span className="text-xs text-muted-foreground">×</span>
              <Input
                type="number"
                min="0"
                step="0.001"
                inputMode="decimal"
                value={it.width}
                onChange={(e) => onPatch({ width: e.target.value })}
                placeholder="W"
                disabled={!canEdit}
                className={cn(CELL, "w-[56px] text-right")}
              />
            </div>
          ) : (
            <Input
              type="number"
              min="0"
              step="0.001"
              inputMode="decimal"
              value={it.quantity}
              onChange={(e) => onPatch({ quantity: e.target.value })}
              disabled={!canEdit}
              className={cn(CELL, "w-[84px] text-right")}
            />
          )}
        </td>

        {/* rate */}
        <td className="px-1 py-1.5">
          <Input
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            value={it.architect_rate}
            onChange={(e) => onPatch({ architect_rate: e.target.value })}
            disabled={!canEdit}
            className={cn(CELL, "w-[100px] text-right")}
          />
        </td>

        {/* gst % */}
        <td className="px-1 py-1.5">
          <Select
            value={it.gst_percent}
            onChange={(e) => onPatch({ gst_percent: Number(e.target.value) })}
            disabled={!canEdit}
            className={cn(CELL, "w-[68px]")}
          >
            {GST_PERCENTS.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </Select>
        </td>

        {/* computed */}
        <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">
          {formatINR(amount, true)}
        </td>
        <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums text-muted-foreground">
          {formatINR(gst, true)}
        </td>
        <td className="whitespace-nowrap px-3 py-1.5 text-right font-semibold tabular-nums">
          {formatINR(total, true)}
        </td>

        {canEdit && (
          <td className="px-1 py-1.5">
            <div className="flex items-center justify-center gap-0.5">
              {it.library_item_id ? (
                <span
                  title={`Saved to library${it.item_code ? ` · ${it.item_code}` : ""}`}
                  className="rounded p-1 text-emerald-600 dark:text-emerald-500"
                >
                  <BookmarkCheck className="h-4 w-4" />
                </span>
              ) : (
                <SaveToLibraryDialog
                  compact
                  defaults={{
                    item_name: it.item_name,
                    unit: it.unit,
                    architect_rate: it.architect_rate,
                    gst_percent: it.gst_percent,
                    description: it.short_description || it.detailed_description,
                  }}
                  sectionType={sectionType}
                  onSaved={onLinkLibrary}
                  disabled={busy || it.item_name.trim() === ""}
                />
              )}
              <button
                type="button"
                onClick={onRemove}
                disabled={busy}
                className="rounded p-1 text-muted-foreground opacity-0 transition hover:bg-destructive/10 hover:text-destructive group-hover:opacity-100 disabled:opacity-50"
                aria-label="Delete item"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </td>
        )}
      </tr>

      {/* expandable detail row */}
      {isOpen && (
        <tr className="bg-muted/20">
          <td colSpan={canEdit ? 10 : 9} className="px-4 py-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs">Detailed description</Label>
                <Textarea
                  rows={2}
                  value={it.detailed_description}
                  onChange={(e) =>
                    onPatch({ detailed_description: e.target.value })
                  }
                  placeholder="Full specification (internal & client only)"
                  disabled={!canEdit}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Remarks</Label>
                <Textarea
                  rows={2}
                  value={it.remarks}
                  onChange={(e) => onPatch({ remarks: e.target.value })}
                  placeholder="Internal notes"
                  disabled={!canEdit}
                />
              </div>
            </div>
            {area && (
              <p className="mt-2 text-xs text-muted-foreground">
                Area:{" "}
                {round2(
                  (Number(it.length) || 0) * (Number(it.width) || 0),
                )}{" "}
                (length × width)
              </p>
            )}
            {canEdit && !it.library_item_id && (
              <p className="mt-3 border-t pt-3 text-xs text-muted-foreground">
                Tip: use the{" "}
                <BookmarkCheck className="inline h-3.5 w-3.5 align-text-bottom" />{" "}
                bookmark action on this row to add it to the material library and
                reuse it across BOQs.
              </p>
            )}
          </td>
        </tr>
      )}
    </>
  );
}
