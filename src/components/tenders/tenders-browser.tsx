"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, Search, X } from "lucide-react";
import { formatDate } from "@/lib/format";
import {
  TENDER_STATUS_LABELS,
  type TenderStatus,
} from "@/lib/validations/tender";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

type BadgeVariant = "default" | "secondary" | "success" | "muted" | "destructive";
const STATUS_VARIANT: Record<TenderStatus, BadgeVariant> = {
  draft: "muted",
  published: "default",
  under_evaluation: "secondary",
  awarded: "success",
  cancelled: "destructive",
};

export type TenderRow = {
  id: string;
  tender_number: string | null;
  title: string;
  status: TenderStatus;
  submission_deadline: string | null;
  updated_at: string;
  project: { name: string } | null;
  boq: { title: string; boq_number: string | null } | null;
};

// Two-level grouping: project name first, then the BOQ each tender was raised
// from, then the tenders themselves. Order in which each project / BOQ is first
// encountered is preserved (callers pre-sort the flat list). Missing project or
// BOQ falls back to an "Unassigned" bucket pushed to the end.
type BoqGroup = { boq: string; boqNumber: string | null; tenders: TenderRow[] };
type ProjectGroup = { project: string; count: number; boqs: BoqGroup[] };

function groupByProject(tenders: TenderRow[]): ProjectGroup[] {
  const projects = new Map<string, Map<string, BoqGroup>>();
  for (const t of tenders) {
    const projectName = t.project?.name ?? "Unassigned";
    const boqName = t.boq?.title ?? "Unassigned BOQ";
    let boqs = projects.get(projectName);
    if (!boqs) {
      boqs = new Map();
      projects.set(projectName, boqs);
    }
    const bucket = boqs.get(boqName);
    if (bucket) bucket.tenders.push(t);
    else boqs.set(boqName, { boq: boqName, boqNumber: t.boq?.boq_number ?? null, tenders: [t] });
  }
  const pushEnd = (name: string, sentinel: string) => (name === sentinel ? 1 : 0);
  return [...projects.entries()]
    .map(([project, boqs]) => {
      const boqList = [...boqs.values()].sort(
        (a, b) => pushEnd(a.boq, "Unassigned BOQ") - pushEnd(b.boq, "Unassigned BOQ"),
      );
      const count = boqList.reduce((n, b) => n + b.tenders.length, 0);
      return { project, count, boqs: boqList };
    })
    .sort((a, b) => pushEnd(a.project, "Unassigned") - pushEnd(b.project, "Unassigned"));
}

function GroupedTenders({
  tenders,
  expanded,
}: {
  tenders: TenderRow[];
  expanded: boolean;
}) {
  const groups = groupByProject(tenders);
  return (
    <div className="space-y-3">
      {groups.map((g) => (
        <ProjectSection
          key={`${g.project}-${expanded}`}
          group={g}
          defaultOpen={expanded}
        />
      ))}
    </div>
  );
}

// Collapsible per-project panel. Collapsed by default so the page is a clean
// list of project names; clicking the header reveals that project's BOQs and the
// tenders raised from each. Auto-opens while a search is active (see caller).
function ProjectSection({
  group: g,
  defaultOpen,
}: {
  group: ProjectGroup;
  defaultOpen: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Card className="overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-muted/40"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <ChevronRight
            className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${
              open ? "rotate-90" : ""
            }`}
          />
          <h2 className="truncate text-base font-semibold tracking-tight">
            {g.project}
          </h2>
        </div>
        <span className="shrink-0 text-xs text-muted-foreground">
          {g.count} tender{g.count === 1 ? "" : "s"}
        </span>
      </button>

      {open && (
        <div className="space-y-5 border-t px-4 py-5">
          {g.boqs.map((b) => (
            <div key={b.boq} className="space-y-3">
              <div className="flex items-baseline gap-2">
                <h3 className="text-sm font-medium text-foreground">{b.boq}</h3>
                {b.boqNumber && (
                  <span className="font-mono text-xs text-muted-foreground">{b.boqNumber}</span>
                )}
              </div>
              {/* Mobile: cards. Desktop: table. */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:hidden">
                {b.tenders.map((t) => (
                  <TenderCard key={t.id} t={t} />
                ))}
              </div>
              <TenderTable tenders={b.tenders} />
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

// Desktop view: a table of tenders. Each row is fully clickable via a stretched
// link.
function TenderTable({ tenders }: { tenders: TenderRow[] }) {
  return (
    <div className="hidden overflow-hidden rounded-md border md:block">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <th className="px-4 py-2.5 font-medium">Tender</th>
              <th className="px-4 py-2.5 font-medium">Number</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
              <th className="px-4 py-2.5 font-medium">Deadline</th>
            </tr>
          </thead>
          <tbody>
            {tenders.map((t) => (
              <tr
                key={t.id}
                className="relative border-b last:border-0 transition-colors hover:bg-muted/40"
              >
                <td className="px-4 py-3 font-medium text-foreground">
                  <Link
                    href={`/tenders/${t.id}`}
                    className="after:absolute after:inset-0"
                  >
                    {t.title}
                  </Link>
                </td>
                <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                  {t.tender_number ?? "—"}
                </td>
                <td className="px-4 py-3">
                  <Badge variant={STATUS_VARIANT[t.status]}>
                    {TENDER_STATUS_LABELS[t.status]}
                  </Badge>
                </td>
                <td className="px-4 py-3 text-xs text-muted-foreground">
                  {t.submission_deadline
                    ? formatDate(t.submission_deadline)
                    : `Updated ${formatDate(t.updated_at)}`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TenderCard({ t }: { t: TenderRow }) {
  return (
    <Link href={`/tenders/${t.id}`} className="group">
      <Card className="h-full transition-colors group-hover:border-foreground/30">
        <CardHeader>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <CardTitle className="truncate text-base">{t.title}</CardTitle>
              <CardDescription className="font-mono text-xs">
                {t.tender_number ?? "—"}
              </CardDescription>
            </div>
            <Badge variant={STATUS_VARIANT[t.status]}>
              {TENDER_STATUS_LABELS[t.status]}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          <div className="text-xs">
            {t.submission_deadline
              ? `Deadline ${formatDate(t.submission_deadline)}`
              : `Updated ${formatDate(t.updated_at)}`}
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}

// Client-side search over the RLS-scoped tender list (already fetched on the
// server). Matches title, tender number, project name and BOQ title; the grouped
// view re-renders against the filtered set.
export function TendersBrowser({ tenders }: { tenders: TenderRow[] }) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tenders;
    return tenders.filter((t) => {
      const haystack = [
        t.title,
        t.tender_number ?? "",
        t.project?.name ?? "",
        t.boq?.title ?? "",
        t.boq?.boq_number ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [tenders, query]);

  return (
    <div className="space-y-5">
      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search tenders by title, number, project or BOQ…"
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

      {filtered.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            No tenders match “{query}”.
          </CardContent>
        </Card>
      ) : (
        <GroupedTenders tenders={filtered} expanded={query.trim().length > 0} />
      )}
    </div>
  );
}
