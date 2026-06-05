"use client";

import { useEffect, useRef } from "react";
import { markTenderViewedAction } from "@/app/(app)/tenders/actions";

// Fires once when a contractor opens a tender, advancing their invitation from
// 'invited' to 'viewed' (best-effort; the action no-ops for any other status).
export function TenderViewedTracker({ tenderId }: { tenderId: string }) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    void markTenderViewedAction({ id: tenderId });
  }, [tenderId]);
  return null;
}
