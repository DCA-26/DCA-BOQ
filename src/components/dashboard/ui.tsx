import Link from "next/link";

// =============================================================================
// Shared, server-safe presentational pieces for the role dashboards (Step 15).
// No "use client" — these are pure render helpers used by the per-role server
// components. Charts are dependency-free (a stacked bar + legend, not an SVG
// library) to keep the bundle lean.
// =============================================================================

export function StatCard({
  label,
  value,
  hint,
  href,
}: {
  label: string;
  value: string | number;
  hint?: string;
  href?: string;
}) {
  const body = (
    <div className="rounded-lg border bg-card p-4 transition-colors hover:bg-accent/40">
      <div className="text-2xl font-bold tabular-nums">{value}</div>
      <div className="mt-0.5 text-sm font-medium">{label}</div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
  return href ? (
    <Link href={href} className="block">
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
// "BOQ status pie chart" (CLAUDE.md §9 admin dashboard).
export function StatusBar({ segments }: { segments: BarSegment[] }) {
  const total = segments.reduce((s, x) => s + x.count, 0);

  if (total === 0) {
    return (
      <p className="py-2 text-sm text-muted-foreground">Nothing to show yet.</p>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted">
        {segments
          .filter((s) => s.count > 0)
          .map((s) => (
            <div
              key={s.label}
              className={s.className}
              style={{ width: `${(s.count / total) * 100}%` }}
              title={`${s.label}: ${s.count}`}
            />
          ))}
      </div>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
        {segments.map((s) => (
          <li key={s.label} className="flex items-center gap-2 text-xs">
            <span className={`h-2.5 w-2.5 rounded-sm ${s.className}`} />
            <span className="text-muted-foreground">{s.label}</span>
            <span className="ml-auto font-medium tabular-nums">{s.count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function EmptyHint({ children }: { children: React.ReactNode }) {
  return (
    <p className="py-6 text-center text-sm text-muted-foreground">{children}</p>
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
