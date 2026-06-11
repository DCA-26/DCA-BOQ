"use client";

import { useMemo, useState } from "react";
import { BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogHeader, DialogFooter } from "@/components/ui/dialog";
import { formatINR } from "@/lib/format";
import { LIBRARY_CATEGORIES } from "@/lib/validations/library";
import { cn } from "@/lib/utils";
import type { MaterialLibraryItem } from "@/types/database";

// Picks items from the Material Library to drop into a BOQ section. Each pick is
// imported immediately (via the parent's onImport); the dialog stays open so
// several items can be added in one go. Imported items become independent BOQ
// rows — editing a BOQ item never changes the library entry.
export function LibraryImportDialog({
  items,
  onImport,
  disabled,
  label = "Import from library",
  triggerClassName,
}: {
  items: MaterialLibraryItem[];
  onImport: (item: MaterialLibraryItem) => Promise<boolean>;
  disabled?: boolean;
  label?: string;
  triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set());

  // Only show category chips for categories that actually have items, kept in
  // the canonical order from the library schema.
  const categories = useMemo(() => {
    const present = new Set(items.map((i) => i.category));
    return LIBRARY_CATEGORIES.filter((c) => present.has(c));
  }, [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((i) => {
      if (category && i.category !== category) return false;
      if (!q) return true;
      return (
        i.item_name.toLowerCase().includes(q) ||
        (i.item_code ?? "").toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q) ||
        (i.sub_category ?? "").toLowerCase().includes(q)
      );
    });
  }, [items, query, category]);

  async function pick(item: MaterialLibraryItem) {
    setBusyId(item.id);
    const ok = await onImport(item);
    setBusyId(null);
    if (ok) {
      setAddedIds((prev) => {
        const next = new Set(prev);
        next.add(item.id);
        return next;
      });
    }
  }

  function close() {
    setOpen(false);
    setQuery("");
    setCategory(null);
    setAddedIds(new Set());
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        disabled={disabled}
        className={triggerClassName}
      >
        <BookOpen className="mr-1.5 h-4 w-4" />
        {label}
      </Button>

      <Dialog
        open={open}
        onOpenChange={(o) => (o ? setOpen(true) : close())}
        className="max-w-lg"
      >
        <DialogHeader
          title="Import from library"
          description="Click an item to add it to this section. You can add several, then close."
        />

        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name, code, or category…"
          className="mb-3"
        />

        {categories.length > 1 && (
          <div className="mb-3 flex flex-wrap gap-1.5">
            <CategoryChip
              label="All"
              active={category === null}
              onClick={() => setCategory(null)}
            />
            {categories.map((c) => (
              <CategoryChip
                key={c}
                label={c}
                active={category === c}
                onClick={() => setCategory(category === c ? null : c)}
              />
            ))}
          </div>
        )}

        <div className="max-h-[55vh] overflow-y-auto rounded-md border">
          {items.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">
              No active library items. Add some under BOQ Library first.
            </p>
          ) : filtered.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">
              No items match
              {query ? ` “${query}”` : ""}
              {category ? ` in ${category}` : ""}.
            </p>
          ) : (
            <ul className="divide-y">
              {filtered.map((i) => {
                const added = addedIds.has(i.id);
                return (
                  <li
                    key={i.id}
                    className="flex items-center justify-between gap-3 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">
                        {i.item_name}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">
                        {[i.item_code, i.category, i.unit]
                          .filter(Boolean)
                          .join(" · ")}{" "}
                        · {formatINR(i.standard_rate, true)} · GST {i.gst_percent}
                        %
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => pick(i)}
                      disabled={busyId !== null}
                      className={cn(
                        "border-slate-600 bg-slate-600 text-white hover:bg-slate-700 hover:text-white",
                        added && "border-slate-400 bg-transparent text-slate-700 hover:bg-slate-100 hover:text-slate-900",
                      )}
                    >
                      {busyId === i.id ? "…" : added ? "Add again" : "Add"}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            onClick={close}
            className="bg-green-600 text-white hover:bg-green-700"
          >
            Done
          </Button>
        </DialogFooter>
      </Dialog>
    </>
  );
}

function CategoryChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded-full border bg-background px-2.5 py-1 text-xs font-medium transition-colors",
        active
          ? "border-primary font-semibold text-primary ring-1 ring-primary"
          : "border-input text-muted-foreground hover:bg-muted",
      )}
    >
      {label}
    </button>
  );
}
