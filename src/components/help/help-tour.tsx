"use client";

import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  ArrowRight,
  Compass,
  Sparkles,
  X,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogHeader } from "@/components/ui/dialog";
import { ROLE_LABELS, type Role } from "@/lib/roles";
import { cn } from "@/lib/utils";

// =============================================================================
// Help & guided tour. The Help dialog gives a short, role-aware quick-start and
// a "Take the tour" action that launches a spotlight walkthrough of the sidebar.
//
// The tour is data-driven: each step targets a sidebar item by its `data-tour`
// attribute (the route). At launch we keep only the steps whose target is
// actually in the DOM, so the walkthrough automatically matches what THIS role
// can see — no role logic duplicated here. Steps with no target (welcome /
// finish) render as a centred card.
// =============================================================================

type TourStep = {
  tour?: string; // data-tour key (route); absent => centred card
  title: string;
  body: string;
};

// Ordered superset. Route steps are filtered to those present for the role.
const STEPS: TourStep[] = [
  {
    title: "Welcome to BOQ Suite",
    body: "A quick 60-second tour of the sidebar so you know where everything lives. You can leave anytime with Skip, or press Esc.",
  },
  {
    tour: "/dashboard",
    title: "Dashboard",
    body: "Your home base. It surfaces what needs your attention — pending reviews, drafts, deadlines and recent activity, tailored to your role.",
  },
  {
    tour: "/projects",
    title: "Projects",
    body: "Every project you can access. Open one to see its overview, team and the BOQs raised under it.",
  },
  {
    tour: "/boqs",
    title: "BOQs",
    body: "Create, edit and track Bills of Quantities through their full lifecycle — draft, senior review, client dispatch and approval.",
  },
  {
    tour: "/library",
    title: "BOQ Library",
    body: "A reusable catalogue of priced items. Import from here while building a BOQ to fill sections in seconds.",
  },
  {
    tour: "/tenders",
    title: "Tenders",
    body: "Turn an approved BOQ into a tender, invite contractors, collect blind bids and compare them to award the lowest quote.",
  },
  {
    tour: "/aggregator",
    title: "BOQ Aggregator",
    body: "Roll several BOQs into a single combined total and export it to PDF or Excel.",
  },
  {
    tour: "/activity",
    title: "Activity",
    body: "A chronological audit trail of every meaningful action across the system.",
  },
  {
    tour: "/users",
    title: "Users",
    body: "Add and manage accounts for every role, and activate or deactivate access.",
  },
  {
    tour: "/notifications",
    title: "Notifications",
    body: "Assignments, approvals, bids and reminders land here. The badge shows your unread count.",
  },
  {
    tour: "/settings",
    title: "Settings",
    body: "Organisation name, logo, currency and contact details that brand the whole workspace.",
  },
  {
    title: "You're all set",
    body: "That's the lay of the land. Reopen this tour anytime from the Help button at the bottom of the sidebar.",
  },
];

type Rect = { top: number; left: number; width: number; height: number };

export function HelpTour({
  role,
  open,
  onOpenChange,
}: {
  role: Role;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [mounted, setMounted] = useState(false);
  const [tourSteps, setTourSteps] = useState<TourStep[] | null>(null);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);

  useEffect(() => setMounted(true), []);

  const active = tourSteps !== null;

  const startTour = useCallback(() => {
    // Keep welcome/finish (no target) + route steps whose element is present.
    const steps = STEPS.filter(
      (s) => !s.tour || document.querySelector(`[data-tour="${s.tour}"]`),
    );
    onOpenChange(false);
    setIndex(0);
    setTourSteps(steps);
  }, [onOpenChange]);

  const endTour = useCallback(() => {
    setTourSteps(null);
    setRect(null);
  }, []);

  // Measure the current step's target (if any) and keep it pinned through
  // scroll/resize. Centred steps clear the rect.
  const measure = useCallback(() => {
    if (!tourSteps) return;
    const step = tourSteps[index];
    const el = step?.tour
      ? document.querySelector(`[data-tour="${step.tour}"]`)
      : null;
    if (!el) {
      setRect(null);
      return;
    }
    const r = el.getBoundingClientRect();
    setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
  }, [tourSteps, index]);

  // On each step, bring the target into view, then measure on the next frame.
  useLayoutEffect(() => {
    if (!active) return;
    const step = tourSteps![index];
    if (step?.tour) {
      document
        .querySelector(`[data-tour="${step.tour}"]`)
        ?.scrollIntoView({ block: "nearest" });
    }
    const id = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(id);
  }, [active, index, tourSteps, measure]);

  useEffect(() => {
    if (!active) return;
    function onChange() {
      measure();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") endTour();
    }
    window.addEventListener("resize", onChange);
    window.addEventListener("scroll", onChange, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("resize", onChange);
      window.removeEventListener("scroll", onChange, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [active, measure, endTour]);

  const total = tourSteps?.length ?? 0;
  const isLast = index === total - 1;

  return (
    <>
      {/* ---- Help dialog ---- */}
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogHeader
          title="Help & guided tour"
          description={`Signed in as ${ROLE_LABELS[role]}.`}
        />
        <div className="space-y-4">
          <button
            type="button"
            onClick={startTour}
            className="flex w-full items-center gap-3 rounded-lg border bg-primary/5 p-3 text-left transition-colors hover:bg-primary/10"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
              <Compass className="h-5 w-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold">Take the tour</span>
              <span className="block text-[13px] text-muted-foreground">
                A guided walkthrough of the sidebar and what each area does.
              </span>
            </span>
          </button>

          <div className="space-y-2 text-[13px] text-muted-foreground">
            <p className="flex items-start gap-2">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span>
                The dashboard always highlights what needs your attention first.
              </span>
            </p>
            <p className="flex items-start gap-2">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span>
                Hover any sidebar icon when collapsed to see its label.
              </span>
            </p>
            <p className="flex items-start gap-2">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span>You can reopen this tour anytime from this Help button.</span>
            </p>
          </div>
        </div>
        <div className="mt-5 flex justify-end">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </div>
      </Dialog>

      {/* ---- Tour overlay (portal) ---- */}
      {mounted &&
        active &&
        createPortal(
          <TourOverlay
            step={tourSteps![index]}
            rect={rect}
            index={index}
            total={total}
            isLast={isLast}
            onBack={() => setIndex((i) => Math.max(0, i - 1))}
            onNext={() => (isLast ? endTour() : setIndex((i) => i + 1))}
            onSkip={endTour}
          />,
          document.body,
        )}
    </>
  );
}

function TourOverlay({
  step,
  rect,
  index,
  total,
  isLast,
  onBack,
  onNext,
  onSkip,
}: {
  step: TourStep;
  rect: Rect | null;
  index: number;
  total: number;
  isLast: boolean;
  onBack: () => void;
  onNext: () => void;
  onSkip: () => void;
}) {
  const PAD = 6;
  // Card placement: beside the spotlit item (sidebar is on the left), clamped to
  // the viewport. With no target, centre it.
  const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
  const vh = typeof window !== "undefined" ? window.innerHeight : 768;
  const CARD_W = 340;

  let cardStyle: React.CSSProperties;
  if (rect && vw >= 640) {
    const left = Math.min(rect.left + rect.width + 16, vw - CARD_W - 12);
    const top = Math.min(Math.max(rect.top - 4, 12), vh - 240);
    cardStyle = { position: "fixed", left, top, width: CARD_W };
  } else {
    cardStyle = {
      position: "fixed",
      left: "50%",
      bottom: 24,
      transform: "translateX(-50%)",
      width: `min(${CARD_W}px, calc(100vw - 24px))`,
    };
  }

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true">
      {/* Backdrop + spotlight. When a target exists, the box-shadow ring dims the
          rest of the screen while leaving the item bright. */}
      {rect ? (
        <div
          className="pointer-events-none fixed rounded-lg ring-2 ring-primary transition-all duration-200"
          style={{
            top: rect.top - PAD,
            left: rect.left - PAD,
            width: rect.width + PAD * 2,
            height: rect.height + PAD * 2,
            boxShadow: "0 0 0 9999px rgba(2, 6, 23, 0.72)",
          }}
        />
      ) : (
        <div className="fixed inset-0 bg-slate-950/72" />
      )}

      {/* Step card */}
      <div
        style={cardStyle}
        className="rounded-xl border bg-card p-4 shadow-2xl"
      >
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-medium text-muted-foreground">
            Step {index + 1} of {total}
          </span>
          <button
            type="button"
            onClick={onSkip}
            aria-label="Skip tour"
            className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <h3 className="text-sm font-semibold tracking-tight">{step.title}</h3>
        <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
          {step.body}
        </p>

        {/* progress dots */}
        <div className="mt-3 flex items-center gap-1.5">
          {Array.from({ length: total }).map((_, i) => (
            <span
              key={i}
              className={cn(
                "h-1.5 rounded-full transition-all",
                i === index ? "w-4 bg-primary" : "w-1.5 bg-muted-foreground/30",
              )}
            />
          ))}
        </div>

        <div className="mt-4 flex items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={onSkip}
            className="text-muted-foreground"
          >
            Skip
          </Button>
          <div className="flex gap-2">
            {index > 0 && (
              <Button variant="outline" size="sm" onClick={onBack}>
                <ArrowLeft className="mr-1 h-3.5 w-3.5" />
                Back
              </Button>
            )}
            <Button size="sm" onClick={onNext}>
              {isLast ? (
                "Done"
              ) : (
                <>
                  Next
                  <ArrowRight className="ml-1 h-3.5 w-3.5" />
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Re-exported icon type so the sidebar can keep its import list tidy if needed.
export type { LucideIcon };
