"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

// =============================================================================
// Notification actions (Step 16). A user marks their OWN notifications read.
// RLS (migration 9: notifications_update using user_id = auth.uid()) is the real
// boundary; the action just scopes the write and re-checks auth.
// =============================================================================

export type ActionResult = { ok: true } | { ok: false; error: string };

const idSchema = z.object({ id: z.string().uuid() });

export async function markNotificationReadAction(
  input: unknown,
): Promise<ActionResult> {
  const { userId } = await requireAuth();

  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };

  const supabase = createClient();
  const { error } = await supabase
    .from("notifications")
    .update({ is_read: true })
    .eq("id", parsed.data.id)
    .eq("user_id", userId);

  if (error) return { ok: false, error: "Couldn't update that notification." };

  revalidatePath("/notifications");
  return { ok: true };
}

export async function markAllNotificationsReadAction(): Promise<ActionResult> {
  const { userId } = await requireAuth();

  const supabase = createClient();
  const { error } = await supabase
    .from("notifications")
    .update({ is_read: true })
    .eq("user_id", userId)
    .eq("is_read", false);

  if (error) return { ok: false, error: "Couldn't update your notifications." };

  revalidatePath("/notifications");
  return { ok: true };
}
