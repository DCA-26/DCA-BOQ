"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Search,
  MapPin,
  Building2,
  User,
  Wallet,
  CalendarRange,
  FolderOpen,
  LayoutGrid,
  Table as TableIcon,
  X,
} from "lucide-react";
import { formatDate, formatINR } from "@/lib/format";
import {
  PROJECT_STATUSES,
  PROJECT_STATUS_LABELS,
  PROJECT_TYPES,
  PROJECT_TYPE_LABELS,
  projectTypeLabel,
  type ProjectStatus,
} from "@/lib/validations/project";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

export type ProjectRow = {
  id: string;
  project_code: string | null;
  name: string;
  location: string | null;
  type: string | null;
  status: ProjectStatus;
  client_name: string | null;
  budget_estimate: number | null;
  start_date: string | null;
  end_date: string | null;
  owner: { full_name: string } | null;
};

// Per-status visual treatment: a coloured dot + chip, plus the accent bar that
// runs down the left edge of each card so status reads at a glance.
const STATUS_STYLE: Record<
  ProjectStatus,
  { dot: string; chip: string; bar: string }
> = {
  draft: {
    dot: "bg-slate-400",
    chip: "bg-slate-100 text-slate-600",
    bar: "bg-slate-300",
  },
  active: {
    dot: "bg-emerald-500",
    chip: "bg-emerald-50 text-emerald-700",
    bar: "bg-emerald-500",
  },
  on_hold: {
    dot: "bg-amber-500",
    chip: "bg-amber-50 text-amber-700",
    bar: "bg-amber-500",
  },
  completed: {
    dot: "bg-blue-500",
    chip: "bg-blue-50 text-blue-700",
    bar: "bg-blue-500",
  },
  cancelled: {
    dot: "bg-rose-500",
    chip: "bg-rose-50 text-rose-700",
    bar: "bg-rose-400",
  },
  archived: {
    dot: "bg-zinc-400",
    chip: "bg-zinc-100 text-zinc-500",
    bar: "bg-zinc-300",
  },
};

type ViewMode = "cards" | "table";
const STORAGE_KEY = "projects-list-view";

type MetaProps = { icon: React.ElementType; children: React.ReactNode };
function Meta({ icon: Icon, children }: MetaProps) {
  return (
    <div className="flex items-center gap-2 text-sm text-muted-foreground">
      <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground/70" />
      <span className="truncate">{children}</span>
    </div>
  );
}

export function ProjectsBrowser({
  projects,
  canCreate,
}: {
  projects: ProjectRow[];
  canCreate: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<ProjectStatus | "all">("all");
  const [type, setType] = useState<string>("all");
  const [view, setView] = useState<ViewMode>("cards");

  // Restore the saved preference after mount (avoids SSR/client mismatch).
  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "cards" || saved === "table") setView(saved);
  }, []);

  function chooseView(next: ViewMode) {
    setView(next);
    window.localStorage.setItem(STORAGE_KEY, next);
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter((p) => {
      if (status !== "all" && p.status !== status) return false;
      if (type !== "all" && p.type !== type) return false;
      if (!q) return true;
      const haystack = [
        p.name,
        p.project_code,
        p.location,
        p.client_name,
        p.owner?.full_name,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [projects, query, status, type]);

  const hasFilters = query.trim() !== "" || status !== "all" || type !== "all";

  function clearFilters() {
    setQuery("");
    setStatus("all");
    setType("all");
  }

  return (
    <div className="space-y-5">
      {/* Search + filter toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name, code, location, client…"
            className="pl-9"
          />
        </div>
        <div className="flex gap-3">
          <Select
            value={status}
            onChange={(e) =>
              setStatus(e.target.value as ProjectStatus | "all")
            }
            className="w-full sm:w-40"
            aria-label="Filter by status"
          >
            <option value="all">All statuses</option>
            {PROJECT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {PROJECT_STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
          <Select
            value={type}
            onChange={(e) => setType(e.target.value)}
            className="w-full sm:w-40"
            aria-label="Filter by type"
          >
            <option value="all">All types</option>
            {PROJECT_TYPES.map((t) => (
              <option key={t} value={t}>
                {PROJECT_TYPE_LABELS[t]}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {/* Result count + clear */}
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>
          {filtered.length}{" "}
          {filtered.length === 1 ? "project" : "projects"}
          {hasFilters && projects.length !== filtered.length
            ? ` of ${projects.length}`
            : ""}
        </span>
        <div className="flex items-center gap-3">
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
              Clear filters
            </button>
          )}
          <div className="inline-flex rounded-md border p-0.5">
            <button
              type="button"
              onClick={() => chooseView("cards")}
              aria-pressed={view === "cards"}
              aria-label="Card view"
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-sm font-medium transition-colors ${
                view === "cards"
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Cards
            </button>
            <button
              type="button"
              onClick={() => chooseView("table")}
              aria-pressed={view === "table"}
              aria-label="Table view"
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-sm font-medium transition-colors ${
                view === "table"
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <TableIcon className="h-3.5 w-3.5" />
              Table
            </button>
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-14 text-center">
            <FolderOpen className="h-8 w-8 text-muted-foreground/50" />
            <p className="text-sm text-muted-foreground">
              {hasFilters
                ? "No projects match your search."
                : canCreate
                  ? "No projects yet. Click “New project” to create your first one."
                  : "You haven't been assigned to any projects yet."}
            </p>
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="text-sm font-medium text-primary hover:underline"
              >
                Clear filters
              </button>
            )}
          </CardContent>
        </Card>
      ) : view === "table" ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-2.5 font-medium">Project</th>
                  <th className="px-4 py-2.5 font-medium">Type</th>
                  <th className="px-4 py-2.5 font-medium">Location</th>
                  <th className="px-4 py-2.5 font-medium">Client</th>
                  <th className="px-4 py-2.5 font-medium">Owner</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 text-right font-medium">Budget</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((p) => {
                  const style = STATUS_STYLE[p.status];
                  return (
                    <tr
                      key={p.id}
                      onClick={() => router.push(`/projects/${p.id}`)}
                      className="cursor-pointer border-b last:border-0 transition-colors hover:bg-muted/40"
                    >
                      <td className="px-4 py-3">
                        <div className="font-medium text-foreground">
                          {p.name}
                        </div>
                        <div className="font-mono text-xs text-muted-foreground">
                          {p.project_code ?? "—"}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {p.type ? projectTypeLabel(p.type) : "—"}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {p.location ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {p.client_name ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {p.owner?.full_name ?? "—"}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${style.chip}`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${style.dot}`}
                          />
                          {PROJECT_STATUS_LABELS[p.status]}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-foreground">
                        {p.budget_estimate != null
                          ? formatINR(p.budget_estimate)
                          : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((p) => {
            const style = STATUS_STYLE[p.status];
            return (
              <Link
                key={p.id}
                href={`/projects/${p.id}`}
                className="group relative overflow-hidden rounded-lg border bg-card shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                {/* status accent bar */}
                <span
                  className={`absolute inset-y-0 left-0 w-1 ${style.bar}`}
                  aria-hidden
                />
                <div className="space-y-4 p-5 pl-6">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate font-semibold leading-tight text-foreground transition-colors group-hover:text-primary">
                        {p.name}
                      </h3>
                      <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                        {p.project_code ?? "—"}
                      </p>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${style.chip}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
                      {PROJECT_STATUS_LABELS[p.status]}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-2 border-t pt-4">
                    {p.type && (
                      <Meta icon={Building2}>{projectTypeLabel(p.type)}</Meta>
                    )}
                    {p.location && <Meta icon={MapPin}>{p.location}</Meta>}
                    {p.client_name && <Meta icon={User}>{p.client_name}</Meta>}
                    <Meta icon={User}>Owner: {p.owner?.full_name ?? "—"}</Meta>
                    {(p.start_date || p.end_date) && (
                      <Meta icon={CalendarRange}>
                        {formatDate(p.start_date)} → {formatDate(p.end_date)}
                      </Meta>
                    )}
                  </div>

                  {p.budget_estimate != null && (
                    <div className="flex items-center gap-2 border-t pt-3">
                      <Wallet className="h-4 w-4 text-primary" />
                      <span className="text-sm font-semibold text-foreground">
                        {formatINR(p.budget_estimate)}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        budget
                      </span>
                    </div>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
