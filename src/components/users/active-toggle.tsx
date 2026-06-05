"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { setUserActiveAction } from "@/app/(app)/users/actions";

// Activate / deactivate control. Self-deactivation is blocked both here (button
// hidden) and in the server action (the real guard).
export function ActiveToggle({
  id,
  isActive,
  isSelf,
}: {
  id: string;
  isActive: boolean;
  isSelf: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // An admin can't deactivate their own account — hide the control entirely.
  if (isSelf && isActive) {
    return <span className="text-xs text-muted-foreground">You</span>;
  }

  async function toggle() {
    setError(null);
    setBusy(true);
    const result = await setUserActiveAction({ id, is_active: !isActive });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        variant={isActive ? "destructive" : "default"}
        size="sm"
        onClick={toggle}
        disabled={busy}
      >
        {busy ? "…" : isActive ? "Deactivate" : "Reactivate"}
      </Button>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </div>
  );
}
