"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogHeader, DialogFooter } from "@/components/ui/dialog";
import { formatINR } from "@/lib/format";
import type { MaterialLibraryItem } from "@/types/database";

// Picks items from the Material Library to drop into a BOQ section. Each pick is
// imported immediately (via the parent's onImport); the dialog stays open so
// several items can be added in one go. Imported items become independent BOQ
// rows — editing a BOQ item never changes the library entry.
export function LibraryImportDialog({
  items,
  onImport,
  disabled,
}: {
  items: MaterialLibraryItem[];
  onImport: (item: MaterialLibraryItem) => Promise<boolean>;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set());

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.item_name.toLowerCase().includes(q) ||
        (i.item_code ?? "").toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q) ||
        (i.sub_category ?? "").toLowerCase().includes(q),
    );
  }, [items, query]);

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
      >
        Import from library
      </Button>

      <Dialog open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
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

        <div className="max-h-[55vh] overflow-y-auto rounded-md border">
          {items.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">
              No active library items. Add some under BOQ Library first.
            </p>
          ) : filtered.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">
              No items match “{query}”.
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
                      variant={added ? "outline" : "default"}
                      onClick={() => pick(i)}
                      disabled={busyId !== null}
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
          <Button type="button" onClick={close}>
            Done
          </Button>
        </DialogFooter>
      </Dialog>
    </>
  );
}
