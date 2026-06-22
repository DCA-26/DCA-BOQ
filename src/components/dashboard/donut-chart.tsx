"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

// =============================================================================
// Interactive, responsive status "pie chart" (CLAUDE.md §9). Dependency-free SVG
// donut: arcs drawn as stroked circle slices via stroke-dasharray/offset (rotated
// so the first slice starts at 12 o'clock). Client component because clicking a
// slice or legend row selects that segment — the centre then swaps from the grand
// total to the selected segment's count + label, and the other arcs dim. Click
// again (or the selected row) to clear. The SVG scales to its container so it
// stays legible from mobile to desktop.
// =============================================================================

export type DonutSegment = {
  label: string;
  count: number;
  color: string; // CSS colour value (hex/rgb) for the arc + legend dot
};

// Internal SVG coordinate system — the rendered size is driven by CSS so the
// chart is responsive; these just set the geometry/proportions.
const SIZE = 132;
const STROKE = 18;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function DonutChart({
  segments,
  centerLabel,
}: {
  segments: DonutSegment[];
  centerLabel?: string;
}) {
  // Index into `segments` of the selected slice, or null for "show total".
  const [selected, setSelected] = useState<number | null>(null);

  const total = segments.reduce((s, x) => s + x.count, 0);

  if (total === 0) {
    return (
      <p className="py-2 text-sm text-muted-foreground">Nothing to show yet.</p>
    );
  }

  const toggle = (i: number) =>
    setSelected((prev) => (prev === i ? null : i));

  // Centre readout: selected segment's count + label, else the grand total.
  const active = selected !== null ? segments[selected] : null;
  const centerValue = active ? active.count : total;
  const centerText = active ? active.label : centerLabel;
  const centerPct = active ? Math.round((active.count / total) * 100) : null;

  let acc = 0;
  const arcs = segments.map((s, i) => {
    const dash = (s.count / total) * CIRCUMFERENCE;
    const arc = {
      index: i,
      label: s.label,
      count: s.count,
      color: s.color,
      dasharray: `${dash} ${CIRCUMFERENCE - dash}`,
      dashoffset: -acc,
    };
    acc += dash;
    return arc;
  });

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:gap-6">
      <div className="relative aspect-square w-32 shrink-0 sm:w-36">
        <svg
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          className="h-full w-full -rotate-90"
          role="img"
          aria-label={centerLabel ? `${centerLabel} breakdown` : "Breakdown"}
        >
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            strokeWidth={STROKE}
            className="stroke-muted"
          />
          {arcs
            .filter((a) => a.count > 0)
            .map((a) => {
              const isActive = selected === a.index;
              const dimmed = selected !== null && !isActive;
              return (
                <circle
                  key={a.label}
                  cx={SIZE / 2}
                  cy={SIZE / 2}
                  r={RADIUS}
                  fill="none"
                  stroke={a.color}
                  strokeWidth={isActive ? STROKE + 4 : STROKE}
                  strokeDasharray={a.dasharray}
                  strokeDashoffset={a.dashoffset}
                  onClick={() => toggle(a.index)}
                  className={cn(
                    "cursor-pointer transition-all",
                    dimmed ? "opacity-25" : "opacity-100",
                  )}
                >
                  <title>{`${a.label}: ${a.count}`}</title>
                </circle>
              );
            })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-3 text-center">
          <span className="text-3xl font-bold leading-none tracking-tight tabular-nums">
            {centerValue}
          </span>
          {centerText && (
            <span
              className={cn(
                "mt-1 max-w-full truncate text-[10px] font-medium uppercase tracking-wide",
                active ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {centerText}
            </span>
          )}
          {centerPct !== null && (
            <span className="mt-0.5 text-[10px] font-medium text-muted-foreground tabular-nums">
              {centerPct}% of {total}
            </span>
          )}
        </div>
      </div>
      <ul className="grid w-full grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2">
        {segments.map((s, i) => {
          const isActive = selected === i;
          const dimmed = selected !== null && !isActive;
          // A zero-count segment has no arc to drill into — show it for legend
          // completeness but don't let it be selected (that would dim the whole
          // chart with nothing highlighted).
          const selectable = s.count > 0;
          return (
            <li key={s.label}>
              <button
                type="button"
                onClick={() => selectable && toggle(i)}
                disabled={!selectable}
                aria-pressed={isActive}
                className={cn(
                  "flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-xs transition-colors",
                  selectable ? "hover:bg-accent/50" : "cursor-default",
                  isActive && "bg-accent/60",
                  dimmed && "opacity-50",
                )}
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-sm"
                  style={{ backgroundColor: s.color }}
                />
                <span
                  className={cn(
                    "truncate",
                    isActive ? "font-medium text-foreground" : "text-muted-foreground",
                  )}
                >
                  {s.label}
                </span>
                <span className="ml-auto font-semibold tabular-nums">{s.count}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
