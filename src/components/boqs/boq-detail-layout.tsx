"use client";

import { useState, type ReactNode } from "react";
import { PanelRightClose, PanelRightOpen } from "lucide-react";

// Wraps the BOQ editor and its workflow / history side panels. By default the
// panels are hidden so the editor uses the full width (cleaner, wider authoring
// surface); a toggle reveals them in a sticky right column when the user wants
// to act on the workflow or inspect approval / version history.
export function BoqDetailLayout({
  editor,
  panels,
  hasPanels,
}: {
  editor: ReactNode;
  panels: ReactNode;
  hasPanels: boolean;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="space-y-3">
      {hasPanels && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            {open ? (
              <PanelRightClose className="h-4 w-4" />
            ) : (
              <PanelRightOpen className="h-4 w-4" />
            )}
            {open ? "Hide workflow & history" : "Workflow & history"}
          </button>
        </div>
      )}

      <div
        className={
          open
            ? "grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start"
            : ""
        }
      >
        {editor}

        {open && hasPanels && (
          <aside className="space-y-4 xl:sticky xl:top-4">{panels}</aside>
        )}
      </div>
    </div>
  );
}
