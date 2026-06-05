"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { setLibraryItemActiveAction } from "@/app/(app)/library/actions";

// Soft-delete (deactivate) / restore control. Library items are never hard-
// deleted — deactivating hides them from new BOQ picks while keeping historical
// references intact. The server action re-checks the role (Admin/Sr only).
export function LibraryActiveToggle({
  id,
  isActive,
}: {
  id: string;
  isActive: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    setError(null);
    setBusy(true);
    const result = await setLibraryItemActiveAction({ id, is_active: !isActive });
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
        {busy ? "…" : isActive ? "Deactivate" : "Restore"}
      </Button>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </div>
  );
}
