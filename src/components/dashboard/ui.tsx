import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

// The status pie chart is interactive (click a slice/legend to drill in), so it
// lives in its own client component; re-exported here so the dashboards keep a
// single import surface for these presentational pieces.
export { DonutChart, type DonutSegment } from "./donut-chart";

// =============================================================================
// Shared, server-safe presentational pieces for the role dashboards (Step 15).
// No "use client" — these are pure render helpers used by the per-role server
// components. Charts are dependency-free (a stacked bar + legend, not an SVG
// library) to keep the bundle lean.
// =============================================================================

// Accent tones for KPI cards. Each pairs a tinted icon chip with a value
// colour; tints use /10 opacity so they read on both light and dark surfaces.
export type KpiTone =
  | "neutral"
  | "primary"
  | "info"
  | "success"
  | "warning"
  | "danger"
  | "violet";

const TONE_CHIP: Record<KpiTone, string> = {
  neutral: "bg-muted text-muted-foreground",
  primary: "bg-primary/10 text-primary",
  info: "bg-blue-500/10 text-blue-600 dark:bg-blue-400/15 dark:text-blue-400",
  success:
    "bg-emerald-500/10 text-emerald-600 dark:bg-emerald-400/15 dark:text-emerald-400",
  warning:
    "bg-amber-500/10 text-amber-600 dark:bg-amber-400/15 dark:text-amber-400",
  danger: "bg-red-500/10 text-red-600 dark:bg-red-400/15 dark:text-red-400",
  violet:
    "bg-violet-500/10 text-violet-600 dark:bg-violet-400/15 dark:text-violet-400",
};

const TONE_VALUE: Record<KpiTone, string> = {
  neutral: "text-foreground",
  primary: "text-foreground",
  info: "text-foreground",
  success: "text-emerald-600 dark:text-emerald-400",
  warning: "text-amber-600 dark:text-amber-400",
  danger: "text-red-600 dark:text-red-400",
  violet: "text-foreground",
};

export function StatCard({
  label,
  value,
  hint,
  href,
  icon: Icon,
  tone = "neutral",
  emphasizeValue = false,
}: {
  label: string;
  value: string | number;
  hint?: string;
  href?: string;
  icon?: LucideIcon;
  tone?: KpiTone;
  /** Colour the number with the tone (use for counts that demand attention). */
  emphasizeValue?: boolean;
}) {
  const body = (
    <div
      className={cn(
        "h-full rounded-xl border bg-card p-4 shadow-sm transition-all sm:p-5",
        href && "hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {label}
          </p>
          <p
            className={cn(
              "mt-1.5 text-2xl font-bold tabular-nums tracking-tight sm:text-3xl",
              emphasizeValue ? TONE_VALUE[tone] : TONE_VALUE.neutral,
            )}
          >
            {value}
          </p>
          {hint && (
            <p className="mt-1 truncate text-xs text-muted-foreground">{hint}</p>
          )}
        </div>
        {Icon && (
          <span
            className={cn(
              "shrink-0 rounded-lg p-2 sm:p-2.5",
              TONE_CHIP[tone],
            )}
            aria-hidden
          >
            <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
          </span>
        )}
      </div>
    </div>
  );
  return href ? (
    <Link href={href} className="block h-full">
      {body}
    </Link>
  ) : (
    body
  );
}

export type BarSegment = {
  label: string;
  count: number;
  className: string; // bg-* colour class
};

// A stacked horizontal bar with a legend — the dependency-free stand-in for the
// "BOQ status pie chart" (CLAUDE.md §9 admin dashboard). Segments grow with
// their share but keep a minimum sliver so small counts stay visible.
export function StatusBar({ segments }: { segments: BarSegment[] }) {
  const total = segments.reduce((s, x) => s + x.count, 0);

  if (total === 0) {
    return (
      <p className="py-2 text-sm text-muted-foreground">Nothing to show yet.</p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex h-3 w-full gap-px overflow-hidden rounded-full bg-muted">
        {segments
          .filter((s) => s.count > 0)
          .map((s) => (
            <div
              key={s.label}
              className={cn("min-w-[6px] first:rounded-l-full last:rounded-r-full", s.className)}
              style={{ flexGrow: s.count }}
              title={`${s.label}: ${s.count}`}
            />
          ))}
      </div>
      <ul className="grid grid-cols-2 gap-x-6 gap-y-1.5 sm:grid-cols-3">
        {segments.map((s) => (
          <li key={s.label} className="flex items-center gap-2 text-xs">
            <span className={cn("h-2.5 w-2.5 shrink-0 rounded-sm", s.className)} />
            <span className="truncate text-muted-foreground">{s.label}</span>
            <span className="ml-auto font-semibold tabular-nums">{s.count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function EmptyHint({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}

// Days/hours until a deadline, as a short human label + an "urgency" flag.
export function countdown(deadline: string | null): {
  label: string;
  passed: boolean;
  urgent: boolean;
} {
  if (!deadline) return { label: "No deadline", passed: false, urgent: false };
  const ms = new Date(deadline).getTime() - Date.now();
  if (ms <= 0) return { label: "Deadline passed", passed: true, urgent: false };
  const hours = ms / 3_600_000;
  if (hours < 24) {
    const h = Math.max(1, Math.round(hours));
    return { label: `${h}h left`, passed: false, urgent: true };
  }
  const days = Math.round(hours / 24);
  return { label: `${days}d left`, passed: false, urgent: days <= 2 };
}
