"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatINR } from "@/lib/format";
import { lineItemAmounts } from "@/lib/calc";
import {
  SECTION_TYPES,
  GST_PERCENTS,
  COMMON_UNITS,
  isAreaSection,
  type SectionType,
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

const AUTOSAVE_MS = 30_000;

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

  const saveLabel =
    saveState === "saving"
      ? "Saving…"
      : saveState === "saved" && !dirty
        ? "All changes saved"
        : saveState === "error"
          ? "Save failed"
          : dirty
            ? "Unsaved changes"
            : "All changes saved";

  return (
    <div className="space-y-6 pb-28">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* ---- BOQ details ---- */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">BOQ details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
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
        </CardContent>
      </Card>

      {/* ---- sections ---- */}
      {sections.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            No sections yet.
            {canEdit ? " Add a section to start building this BOQ." : ""}
          </CardContent>
        </Card>
      ) : (
        sections.map((sec) => {
          const secItems = itemsBySection[sec.id] ?? [];
          const area = isAreaSection(sec.section_type);
          return (
            <Card key={sec.id}>
              <CardHeader>
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-[200px_1fr]">
                    <div className="space-y-1.5">
                      <Label htmlFor={`sectype_${sec.id}`}>Type</Label>
                      <Select
                        id={`sectype_${sec.id}`}
                        value={sec.section_type}
                        onChange={(e) =>
                          patchSection(sec.id, {
                            section_type: e.target.value as SectionType,
                          })
                        }
                        disabled={!canEdit}
                      >
                        {SECTION_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`secname_${sec.id}`}>Section name</Label>
                      <Input
                        id={`secname_${sec.id}`}
                        value={sec.section_name}
                        onChange={(e) =>
                          patchSection(sec.id, { section_name: e.target.value })
                        }
                        disabled={!canEdit}
                      />
                    </div>
                  </div>
                  {canEdit && (
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      onClick={() => removeSection(sec.id)}
                      disabled={busy}
                    >
                      Remove section
                    </Button>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {secItems.length === 0 ? (
                  <p className="rounded-md border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
                    No items in this section yet.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {secItems.map((it) => {
                      const c = calc(it);
                      return (
                        <li
                          key={it.id}
                          className="rounded-md border p-3 sm:p-4"
                        >
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                            <div className="space-y-1.5 sm:col-span-5">
                              <Label htmlFor={`name_${it.id}`}>Item</Label>
                              <Input
                                id={`name_${it.id}`}
                                value={it.item_name}
                                onChange={(e) =>
                                  patchItem(it.id, { item_name: e.target.value })
                                }
                                disabled={!canEdit}
                              />
                              {it.item_code && (
                                <p className="font-mono text-xs text-muted-foreground">
                                  {it.item_code}
                                </p>
                              )}
                            </div>
                            <div className="space-y-1.5 sm:col-span-2">
                              <Label htmlFor={`unit_${it.id}`}>Unit</Label>
                              <Input
                                id={`unit_${it.id}`}
                                value={it.unit}
                                onChange={(e) =>
                                  patchItem(it.id, { unit: e.target.value })
                                }
                                list="boq-units"
                                disabled={!canEdit}
                              />
                            </div>

                            {area ? (
                              <>
                                <div className="space-y-1.5 sm:col-span-2">
                                  <Label htmlFor={`len_${it.id}`}>Length</Label>
                                  <Input
                                    id={`len_${it.id}`}
                                    type="number"
                                    min="0"
                                    step="0.001"
                                    inputMode="decimal"
                                    value={it.length}
                                    onChange={(e) =>
                                      patchItem(it.id, { length: e.target.value })
                                    }
                                    disabled={!canEdit}
                                  />
                                </div>
                                <div className="space-y-1.5 sm:col-span-2">
                                  <Label htmlFor={`wid_${it.id}`}>Width</Label>
                                  <Input
                                    id={`wid_${it.id}`}
                                    type="number"
                                    min="0"
                                    step="0.001"
                                    inputMode="decimal"
                                    value={it.width}
                                    onChange={(e) =>
                                      patchItem(it.id, { width: e.target.value })
                                    }
                                    disabled={!canEdit}
                                  />
                                </div>
                              </>
                            ) : (
                              <div className="space-y-1.5 sm:col-span-2">
                                <Label htmlFor={`qty_${it.id}`}>Qty</Label>
                                <Input
                                  id={`qty_${it.id}`}
                                  type="number"
                                  min="0"
                                  step="0.001"
                                  inputMode="decimal"
                                  value={it.quantity}
                                  onChange={(e) =>
                                    patchItem(it.id, { quantity: e.target.value })
                                  }
                                  disabled={!canEdit}
                                />
                              </div>
                            )}

                            <div className="space-y-1.5 sm:col-span-2">
                              <Label htmlFor={`rate_${it.id}`}>Rate (₹)</Label>
                              <Input
                                id={`rate_${it.id}`}
                                type="number"
                                min="0"
                                step="0.01"
                                inputMode="decimal"
                                value={it.architect_rate}
                                onChange={(e) =>
                                  patchItem(it.id, {
                                    architect_rate: e.target.value,
                                  })
                                }
                                disabled={!canEdit}
                              />
                            </div>
                            <div className="space-y-1.5 sm:col-span-1">
                              <Label htmlFor={`gst_${it.id}`}>GST %</Label>
                              <Select
                                id={`gst_${it.id}`}
                                value={it.gst_percent}
                                onChange={(e) =>
                                  patchItem(it.id, {
                                    gst_percent: Number(e.target.value),
                                  })
                                }
                                disabled={!canEdit}
                              >
                                {GST_PERCENTS.map((g) => (
                                  <option key={g} value={g}>
                                    {g}
                                  </option>
                                ))}
                              </Select>
                            </div>
                          </div>

                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                            <div className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
                              {area && (
                                <span>
                                  Area:{" "}
                                  {round2(
                                    (Number(it.length) || 0) *
                                      (Number(it.width) || 0),
                                  )}
                                </span>
                              )}
                              <span>Amount: {formatINR(c.amount, true)}</span>
                              <span>GST: {formatINR(c.gst, true)}</span>
                              <span className="font-medium text-foreground">
                                Total: {formatINR(c.total, true)}
                              </span>
                            </div>
                            {canEdit && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => removeItem(it.id)}
                                disabled={busy}
                              >
                                Delete
                              </Button>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  {canEdit ? (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => addItem(sec.id)}
                        disabled={busy}
                      >
                        Add item
                      </Button>
                      <LibraryImportDialog
                        items={libraryItems}
                        onImport={(lib) => importItem(sec.id, lib)}
                        disabled={busy}
                      />
                    </div>
                  ) : (
                    <span />
                  )}
                  <div className="text-sm font-medium">
                    Section total:{" "}
                    {formatINR(totals.perSection[sec.id] ?? 0, true)}
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })
      )}

      {canEdit && (
        <Button type="button" variant="outline" onClick={addSection} disabled={busy}>
          Add section
        </Button>
      )}

      <datalist id="boq-units">
        {COMMON_UNITS.map((u) => (
          <option key={u} value={u} />
        ))}
      </datalist>

      {/* ---- sticky totals / save bar ---- */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="text-sm">
            <span className="text-muted-foreground">Grand total: </span>
            <span className="text-base font-semibold">
              {formatINR(totals.grand, true)}
            </span>
            <span className="ml-3 hidden text-xs text-muted-foreground sm:inline">
              Subtotal {formatINR(totals.subtotal, true)} · GST{" "}
              {formatINR(totals.gst, true)}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span
              className={
                saveState === "error"
                  ? "text-sm text-destructive"
                  : "text-sm text-muted-foreground"
              }
            >
              {saveLabel}
            </span>
            {canEdit ? (
              <Button
                type="button"
                onClick={() => void save()}
                disabled={saveState === "saving" || !dirty}
              >
                {saveState === "saving" ? "Saving…" : "Save"}
              </Button>
            ) : (
              <Button type="button" variant="outline" onClick={() => router.refresh()}>
                Refresh
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
