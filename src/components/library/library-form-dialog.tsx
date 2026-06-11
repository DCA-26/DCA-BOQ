"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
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
import {
  createLibraryItemAction,
  updateLibraryItemAction,
} from "@/app/(app)/library/actions";
import type { MaterialLibraryItem } from "@/types/database";

type Props =
  | { mode: "create"; item?: undefined }
  | { mode: "edit"; item: MaterialLibraryItem };

// Single form used for both adding and editing a library item. Admin + Sr only
// (the page only renders this for those roles; the server action re-checks).
export function LibraryFormDialog(props: Props) {
  const router = useRouter();
  const editing = props.mode === "edit";
  const item = props.item;

  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [itemName, setItemName] = useState(item?.item_name ?? "");
  const [category, setCategory] = useState<LibraryCategory>(
    (item?.category as LibraryCategory) ?? "Civil",
  );
  const [subCategory, setSubCategory] = useState(item?.sub_category ?? "");
  const [unit, setUnit] = useState(item?.unit ?? "");
  const [rate, setRate] = useState(
    item ? String(item.standard_rate) : "",
  );
  const [gst, setGst] = useState<number>(item?.gst_percent ?? 18);
  const [description, setDescription] = useState(item?.description ?? "");

  function reset() {
    setError(null);
    if (!editing) {
      setItemName("");
      setCategory("Civil");
      setSubCategory("");
      setUnit("");
      setRate("");
      setGst(18);
      setDescription("");
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const payload = {
      item_name: itemName,
      category,
      sub_category: subCategory,
      unit,
      standard_rate: rate,
      gst_percent: gst,
      description,
    };

    const result = editing
      ? await updateLibraryItemAction({ id: item!.id, ...payload })
      : await createLibraryItemAction(payload);

    setSubmitting(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    setOpen(false);
    reset();
    router.refresh();
  }

  return (
    <>
      {editing ? (
        <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
          Edit
        </Button>
      ) : (
        <Button onClick={() => setOpen(true)}>Add item</Button>
      )}

      <Dialog open={open} onOpenChange={setOpen} className="max-w-lg">
        <DialogHeader
          title={editing ? "Edit item" : "Add library item"}
          description={
            editing
              ? "Update this catalogue item. The item code can't be changed."
              : "Add a reusable item to the material library. A code is assigned automatically."
          }
        />

        {error && (
          <Alert variant="destructive" className="mb-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {editing && item?.item_code && (
            <div className="space-y-2">
              <Label htmlFor="item_code">Item code</Label>
              <Input id="item_code" value={item.item_code} disabled />
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="item_name">Item name</Label>
            <Input
              id="item_name"
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              disabled={submitting}
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="category">Category</Label>
              <Select
                id="category"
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
              <Label htmlFor="sub_category">Sub-category (optional)</Label>
              <Input
                id="sub_category"
                value={subCategory}
                onChange={(e) => setSubCategory(e.target.value)}
                disabled={submitting}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="unit">Unit</Label>
              <Input
                id="unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                list="library-units"
                placeholder="e.g. Cum"
                disabled={submitting}
                required
              />
              <datalist id="library-units">
                {COMMON_UNITS.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </div>
            <div className="space-y-2">
              <Label htmlFor="standard_rate">Rate (₹)</Label>
              <Input
                id="standard_rate"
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
              <Label htmlFor="gst_percent">GST %</Label>
              <Select
                id="gst_percent"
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
            <Label htmlFor="description">Description (optional)</Label>
            <Textarea
              id="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={submitting}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setOpen(false);
                reset();
              }}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting
                ? "Saving…"
                : editing
                  ? "Save changes"
                  : "Add item"}
            </Button>
          </DialogFooter>
        </form>
      </Dialog>
    </>
  );
}
