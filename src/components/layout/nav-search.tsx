"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Search,
  X,
  FolderKanban,
  FileSpreadsheet,
  Gavel,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";

export type SearchEntity = "project" | "boq" | "tender";

export type SearchItem = {
  id: string;
  type: SearchEntity;
  title: string;
  subtitle: string | null;
  href: string;
};

const ICON: Record<SearchEntity, typeof FolderKanban> = {
  project: FolderKanban,
  boq: FileSpreadsheet,
  tender: Gavel,
};

const LABEL: Record<SearchEntity, string> = {
  project: "Project",
  boq: "BOQ",
  tender: "Tender",
};

// Global quick-search for the top navbar — available on every page. Searches the
// data the signed-in role can see (RLS-scoped on the server, passed in as a flat
// list). Type to filter; click a result to jump. The dropdown closes on outside
// click or Escape so it never lingers over page content.
export function NavSearch({ items }: { items: SearchItem[] }) {
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return items
      .filter((i) =>
        `${i.title} ${i.subtitle ?? ""}`.toLowerCase().includes(q),
      )
      .slice(0, 12);
  }, [items, query]);

  const q = query.trim();

  // Dismiss the results on an outside click or Escape.
  useEffect(() => {
    if (!q) return;
    function onClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setQuery("");
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setQuery("");
    }
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [q]);

  return (
    <div ref={containerRef} className="relative w-full max-w-md">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search projects, BOQs and tenders…"
          className="pl-9 pr-9"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label="Clear search"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {q && (
        <Card className="absolute left-0 z-30 mt-2 w-full overflow-hidden p-1 shadow-lg">
          {results.length === 0 ? (
            <div className="px-3 py-4 text-center text-sm text-muted-foreground">
              No matches for “{q}”.
            </div>
          ) : (
            <ul className="max-h-80 overflow-y-auto">
              {results.map((r) => {
                const Icon = ICON[r.type];
                return (
                  <li key={`${r.type}-${r.id}`}>
                    <Link
                      href={r.href}
                      onClick={() => setQuery("")}
                      className="flex items-center gap-3 rounded-md px-3 py-2 transition-colors hover:bg-accent"
                    >
                      <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {r.title}
                        </span>
                        {r.subtitle && (
                          <span className="block truncate text-xs text-muted-foreground">
                            {r.subtitle}
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                        {LABEL[r.type]}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
