"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Building2, Upload, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  updateOrgLogoAction,
  removeOrgLogoAction,
} from "@/app/(app)/settings/actions";

// Admin-only org logo uploader (CLAUDE.md §11). Accepts PNG/JPG up to 2 MB,
// uploads to the public `org-assets` Storage bucket via the server action, and
// shows a live preview. The saved logo appears in the sidebar brand.
const ACCEPT = "image/png,image/jpeg";
const MAX_BYTES = 2 * 1024 * 1024;

export function LogoUploadForm({ logoUrl }: { logoUrl: string | null }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    setError(null);
    setSaved(false);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!["image/png", "image/jpeg"].includes(file.type)) {
      setError("Logo must be a PNG or JPG image.");
      e.target.value = "";
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("Logo must be 2 MB or smaller.");
      e.target.value = "";
      return;
    }

    const formData = new FormData();
    formData.append("logo", file);

    setBusy(true);
    const result = await updateOrgLogoAction(formData);
    setBusy(false);
    e.target.value = "";

    if (!result.ok) {
      setError(result.error);
      return;
    }
    setSaved(true);
    router.refresh();
  }

  async function handleRemove() {
    setError(null);
    setSaved(false);
    setBusy(true);
    const result = await removeOrgLogoAction();
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {saved && !error && (
        <Alert variant="success">
          <AlertDescription>Logo updated.</AlertDescription>
        </Alert>
      )}

      <div className="flex items-center gap-4">
        <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted/40">
          {logoUrl ? (
            <Image
              src={logoUrl}
              alt="Organization logo"
              width={80}
              height={80}
              className="h-full w-full object-contain"
              unoptimized
            />
          ) : (
            <Building2 className="h-8 w-8 text-muted-foreground" />
          )}
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => inputRef.current?.click()}
              disabled={busy}
            >
              <Upload className="mr-2 h-4 w-4" />
              {busy ? "Uploading…" : logoUrl ? "Replace logo" : "Upload logo"}
            </Button>
            {logoUrl && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleRemove}
                disabled={busy}
              >
                <Trash2 className="mr-2 h-4 w-4" />
                Remove
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            PNG or JPG, up to 2 MB. Square images look best.
          </p>
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        className="hidden"
        onChange={handleFile}
        disabled={busy}
      />
    </div>
  );
}
