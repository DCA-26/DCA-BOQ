"use client";

import {
  TRADE_DOMAINS,
  TRADE_DOMAIN_LABELS,
  type TradeDomain,
} from "@/lib/validations/vendor";
import { cn } from "@/lib/utils";

// A toggle-chip row for picking one or more trade domains (Civil, Electrical,
// …). Shared by the tender invite filter / add-vendor form and the Admin user
// form. `value` is a Set of selected domain values; `onToggle` flips one.
export function DomainChips({
  value,
  onToggle,
  disabled,
}: {
  value: Set<string>;
  onToggle: (d: TradeDomain) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {TRADE_DOMAINS.map((d) => {
        const active = value.has(d);
        return (
          <button
            key={d}
            type="button"
            disabled={disabled}
            onClick={() => onToggle(d)}
            aria-pressed={active}
            className={cn(
              "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
              active
                ? "border-primary bg-primary text-primary-foreground"
                : "border-input bg-background text-muted-foreground hover:bg-muted",
              disabled && "opacity-50",
            )}
          >
            {TRADE_DOMAIN_LABELS[d]}
          </button>
        );
      })}
    </div>
  );
}

// Read-only badges showing a vendor's trade domains (in lists).
export function SpecBadges({ specializations }: { specializations: string[] }) {
  if (!specializations || specializations.length === 0) return null;
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {specializations.map((s) => (
        <span
          key={s}
          className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"
        >
          {TRADE_DOMAIN_LABELS[s as TradeDomain] ?? s}
        </span>
      ))}
    </div>
  );
}
