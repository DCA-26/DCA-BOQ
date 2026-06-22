"use client";

import { useState } from "react";
import { BookmarkPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Dialog, DialogHeader, DialogFooter } from "@/components/ui/dialog";
import {
  LIBRARY_CATEGORIES,
  GST_PERCENTS,
  COMMON_UNITS,
  type LibraryCategory,
} from "@/lib/validations/library";
import { createLibraryItemAction } from "@/app/(app)/library/actions";

// "Save to Library" for a manually-entered BOQ row. Pre-fills from the row the
// user already typed, asks for the one thing the catalogue needs that a BOQ item
// doesn't carry — a category (and optional sub-category) — then creates a
// reusable material_library entry (code auto-assigned, LIB-CAT-NNN). On success
// the parent links the BOQ row to the new entry so it isn't saved twice.
//
// Open to all internal staff incl. Jr. Architects (server action + RLS allow it).

// Section types and library categories mostly overlap; "Other" has no library
// category, so fall back to Civil. Keeps the default sensible without guessing.
function defaultCategoryFor(sectionType: string): LibraryCategory {
  return (LIBRARY_CATEGORIES as readonly string[]).includes(sectionType)
    ? (sectionType as LibraryCategory)
    : "Civil";
}

export function SaveToLibraryDialog({
  defaults,
  sectionType,
  onSaved,
  disabled,
  compact,
}: {
  defaults: {
    item_name: string;
    unit: string;
    architect_rate: string;
    gst_percent: number;
    description: string;
  };
  sectionType: string;
  onSaved: (libraryItemId: string, itemCode: string | null) => void;
  disabled?: boolean;
  // compact = icon-only trigger that sits inline in the BOQ item row's action
  // column (alongside delete). Full button is used elsewhere (e.g. detail panel).
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [itemName, setItemName] = useState(defaults.item_name);
  const [category, setCategory] = useState<LibraryCategory>(
    defaultCategoryFor(sectionType),
  );
  const [subCategory, setSubCategory] = useState("");
  const [unit, setUnit] = useState(defaults.unit);
  const [rate, setRate] = useState(defaults.architect_rate);
  const [gst, setGst] = useState<number>(defaults.gst_percent);
  const [description, setDescription] = useState(defaults.description);

  // Re-seed from the current row each time the dialog is opened — the user may
  // have edited the row since the component first mounted.
  function openDialog() {
    setError(null);
    setItemName(defaults.item_name);
    setCategory(defaultCategoryFor(sectionType));
    setSubCategory("");
    setUnit(defaults.unit);
    setRate(defaults.architect_rate);
    setGst(defaults.gst_percent);
    setDescription(defaults.description);
    setOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const result = await createLibraryItemAction({
      item_name: itemName,
      category,
      sub_category: subCategory,
      unit,
      standard_rate: rate === "" ? 0 : rate,
      gst_percent: gst,
      description,
    });

    setSubmitting(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    onSaved(result.id, result.item_code);
    setOpen(false);
  }

  return (
    <>
      {compact ? (
        <button
          type="button"
          onClick={openDialog}
          disabled={disabled}
          title="Save to library"
          aria-label="Save to library"
          className="rounded p-1 text-muted-foreground transition hover:bg-primary/10 hover:text-primary disabled:opacity-40"
        >
          <BookmarkPlus className="h-4 w-4" />
        </button>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={openDialog}
          disabled={disabled}
        >
          <BookmarkPlus className="mr-1.5 h-4 w-4" />
          Save to Library
        </Button>
      )}

      <Dialog open={open} onOpenChange={setOpen} className="max-w-lg">
        <DialogHeader
          title="Save to library"
          description="Add this item to the material library so it can be reused. A code is assigned automatically."
        />

        {error && (
          <Alert variant="destructive" className="mb-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="lib_item_name">Item name</Label>
            <Input
              id="lib_item_name"
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              disabled={submitting}
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="lib_category">Category</Label>
              <Select
                id="lib_category"
                value={category}
                onChange={(e) => setCategory(e.target.value as LibraryCategory)}
                disabled={submitting}
              >
                {LIBRARY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="lib_sub_category">Sub-category (optional)</Label>
              <Input
                id="lib_sub_category"
                value={subCategory}
                onChange={(e) => setSubCategory(e.target.value)}
                disabled={submitting}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="lib_unit">Unit</Label>
              <Input
                id="lib_unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                list="save-library-units"
                placeholder="e.g. Cum"
                disabled={submitting}
                required
              />
              <datalist id="save-library-units">
                {COMMON_UNITS.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </div>
            <div className="space-y-2">
              <Label htmlFor="lib_rate">Rate (₹)</Label>
              <Input
                id="lib_rate"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={rate}
                onChange={(e) => setRate(e.target.value)}
                placeholder="0.00"
                disabled={submitting}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lib_gst">GST %</Label>
              <Select
                id="lib_gst"
                value={gst}
                onChange={(e) => setGst(Number(e.target.value))}
                disabled={submitting}
              >
                {GST_PERCENTS.map((g) => (
                  <option key={g} value={g}>
                    {g}%
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="lib_description">Description (optional)</Label>
            <Textarea
              id="lib_description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={submitting}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Saving…" : "Save to library"}
            </Button>
          </DialogFooter>
        </form>
      </Dialog>
    </>
  );
}
