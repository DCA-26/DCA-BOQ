"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

// Client-side tab switcher for the project detail page. Each tab's content is
// server-rendered upstream and passed in as a ReactNode, so RLS-scoped data is
// still fetched on the server — this only toggles which panel is visible.
export type ProjectTab = {
  key: string;
  label: string;
  count?: number;
  content: React.ReactNode;
};

export function ProjectTabs({
  tabs,
  defaultTab,
}: {
  tabs: ProjectTab[];
  defaultTab?: string;
}) {
  // Land on `defaultTab` when it exists, otherwise the first tab.
  const initial =
    (defaultTab && tabs.some((t) => t.key === defaultTab) && defaultTab) ||
    tabs[0]?.key;
  const [active, setActive] = useState(initial);
  const activeTab = tabs.find((t) => t.key === active) ?? tabs[0];

  return (
    <div className="space-y-6">
      <div className="flex gap-1 overflow-x-auto rounded-lg border bg-muted/50 p-1">
        {tabs.map((tab) => {
          const isActive = tab.key === active;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActive(tab.key)}
              className={cn(
                "flex flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-md px-4 py-2 text-sm font-semibold transition-colors",
                isActive
                  ? "bg-background text-primary shadow-sm ring-1 ring-border"
                  : "text-muted-foreground hover:bg-background/60 hover:text-foreground",
              )}
            >
              {tab.label}
              {tab.count !== undefined && (
                <span
                  className={cn(
                    "inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-semibold",
                    isActive
                      ? "bg-primary/15 text-primary"
                      : "bg-muted text-muted-foreground",
                  )}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div>{activeTab?.content}</div>
    </div>
  );
}
