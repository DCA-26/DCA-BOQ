"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { orgSettingsSchema } from "@/lib/validations/settings";

export type ActionResult = { ok: true } | { ok: false; error: string };

// ---------------------------------------------------------------------------
// updateOrgSettingsAction — Admin only (CLAUDE.md §11). Edits the single
// organization_settings row. The RLS update policy already requires is_admin(),
// and we re-check the role here too. Updates the existing row by id; if none
// exists (shouldn't happen post-setup), inserts one.
// ---------------------------------------------------------------------------
export async function updateOrgSettingsAction(
  input: unknown,
): Promise<ActionResult> {
  await requireRole(["admin"]);

  const parsed = orgSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid input.",
    };
  }
  const { org_name, default_currency, address, phone, email } = parsed.data;

  const supabase = createClient();

  const { data: existing } = await supabase
    .from("organization_settings")
    .select("id")
    .limit(1)
    .maybeSingle();

  const values = { org_name, default_currency, address, phone, email };

  const { error } = existing
    ? await supabase
        .from("organization_settings")
        .update(values)
        .eq("id", (existing as { id: string }).id)
    : await supabase.from("organization_settings").insert(values);

  if (error) {
    return { ok: false, error: "Couldn't save settings. Please try again." };
  }

  revalidatePath("/settings");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// updateOrgLogoAction — Admin only. Uploads a PNG/JPG to the public
// `org-assets` Storage bucket and saves its public URL on the single
// organization_settings row. The bucket's RLS (org_assets_admin_insert) also
// requires is_admin(); we re-check the role here and validate the file.
// ---------------------------------------------------------------------------
const LOGO_MAX_BYTES = 2 * 1024 * 1024; // 2 MB
const LOGO_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
};

export type LogoResult =
  | { ok: true; url: string }
  | { ok: false; error: string };

export async function updateOrgLogoAction(
  formData: FormData,
): Promise<LogoResult> {
  await requireRole(["admin"]);

  const file = formData.get("logo");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: "Please choose a logo image to upload." };
  }
  const ext = LOGO_TYPES[file.type];
  if (!ext) {
    return { ok: false, error: "Logo must be a PNG or JPG image." };
  }
  if (file.size > LOGO_MAX_BYTES) {
    return { ok: false, error: "Logo must be 2 MB or smaller." };
  }

  const supabase = createClient();

  const { data: existing } = await supabase
    .from("organization_settings")
    .select("id")
    .limit(1)
    .maybeSingle();

  if (!existing) {
    return { ok: false, error: "Set up the organization before adding a logo." };
  }

  const path = `logo-${Date.now()}.${ext}`;
  const bytes = new Uint8Array(await file.arrayBuffer());

  const { error: uploadError } = await supabase.storage
    .from("org-assets")
    .upload(path, bytes, { contentType: file.type, upsert: true });

  if (uploadError) {
    return { ok: false, error: "Couldn't upload the logo. Please try again." };
  }

  const {
    data: { publicUrl },
  } = supabase.storage.from("org-assets").getPublicUrl(path);

  const { error } = await supabase
    .from("organization_settings")
    .update({ org_logo_url: publicUrl })
    .eq("id", (existing as { id: string }).id);

  if (error) {
    return { ok: false, error: "Couldn't save the logo. Please try again." };
  }

  revalidatePath("/settings");
  revalidatePath("/", "layout");
  return { ok: true, url: publicUrl };
}

// ---------------------------------------------------------------------------
// removeOrgLogoAction — Admin only. Clears org_logo_url (reverts to the default
// brand mark). Leaves the stored file in place; it's harmless and cheap.
// ---------------------------------------------------------------------------
export async function removeOrgLogoAction(): Promise<ActionResult> {
  await requireRole(["admin"]);

  const supabase = createClient();
  const { data: existing } = await supabase
    .from("organization_settings")
    .select("id")
    .limit(1)
    .maybeSingle();

  if (!existing) return { ok: true };

  const { error } = await supabase
    .from("organization_settings")
    .update({ org_logo_url: null })
    .eq("id", (existing as { id: string }).id);

  if (error) {
    return { ok: false, error: "Couldn't remove the logo. Please try again." };
  }

  revalidatePath("/settings");
  revalidatePath("/", "layout");
  return { ok: true };
}
