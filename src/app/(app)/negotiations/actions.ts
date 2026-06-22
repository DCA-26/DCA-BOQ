"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  saveNegotiationSchema,
  setNegotiationStatusSchema,
} from "@/lib/validations/negotiation";

// =============================================================================
// Negotiation actions — Admin + Sr. Architect ONLY (re-checked here AND gated by
// RLS: is_sr_or_admin() + has_tender_access). A managing user picks a SUBMITTED
// bid and negotiates it down. The original vendor_bids / vendor_bid_items rows
// are never written; the negotiated figures live in tender_negotiations(_items).
// negotiated_amount is computed by a DB trigger (rate × qty) — never sent here.
// =============================================================================

const CAN_NEGOTIATE = ["admin", "sr_architect"] as const;

export type ActionResult = { ok: true } | { ok: false; error: string };
type SaveResult = { ok: true; negotiation_id: string } | { ok: false; error: string };

function friendly(message: string): string {
  // Surface the real Postgres/RLS error in the server log — the user only ever
  // sees the friendly text, so without this a misconfigured DB (e.g. a migration
  // that hasn't been applied) is invisible. Safe: never reaches the client.
  console.error("[negotiation] action failed:", message);
  const m = message.toLowerCase();
  if (m.includes("row-level") || m.includes("policy") || m.includes("permission")) {
    return "You don't have permission to do that.";
  }
  if (m.includes("does not exist") || m.includes("relation")) {
    return "The negotiation tables aren't set up yet. Apply the latest database migrations and try again.";
  }
  return "Something went wrong. Please try again.";
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

// ---------------------------------------------------------------------------
// SAVE — upsert the negotiation for a (tender, bid) and replace its line rates.
// Creates the negotiation on first save. A finalized negotiation must be
// re-opened before it can be edited again.
// ---------------------------------------------------------------------------
export async function saveNegotiationAction(input: unknown): Promise<SaveResult> {
  const { userId } = await requireRole([...CAN_NEGOTIATE]);

  const parsed = saveNegotiationSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { tender_id, bid_id, overall_discount_pct, overall_discount_amount, notes, items } =
    parsed.data;

  const supabase = createClient();

  // The bid must belong to this tender and be SUBMITTED (RLS already scopes
  // vendor_bids to admin/sr with project access).
  const { data: bidRow } = await supabase
    .from("vendor_bids")
    .select("id, tender_id, status")
    .eq("id", bid_id)
    .maybeSingle();
  const bid = bidRow as { id: string; tender_id: string; status: string } | null;
  if (!bid || bid.tender_id !== tender_id) {
    return { ok: false, error: "That bid doesn't belong to this tender." };
  }
  if (bid.status !== "submitted") {
    return { ok: false, error: "Only a submitted bid can be negotiated." };
  }

  // Find or create the negotiation header.
  const { data: existingRow } = await supabase
    .from("tender_negotiations")
    .select("id, status")
    .eq("tender_id", tender_id)
    .eq("bid_id", bid_id)
    .maybeSingle();
  const existing = existingRow as { id: string; status: string } | null;

  let negotiationId: string;
  if (existing) {
    if (existing.status === "finalized") {
      return {
        ok: false,
        error: "This negotiation is finalized. Re-open it to make changes.",
      };
    }
    const { error } = await supabase
      .from("tender_negotiations")
      .update({
        overall_discount_pct,
        overall_discount_amount,
        notes,
      })
      .eq("id", existing.id);
    if (error) return { ok: false, error: friendly(error.message) };
    negotiationId = existing.id;
  } else {
    const { data: inserted, error } = await supabase
      .from("tender_negotiations")
      .insert({
        tender_id,
        bid_id,
        overall_discount_pct,
        overall_discount_amount,
        notes,
        created_by: userId,
      })
      .select("id")
      .maybeSingle();
    if (error) return { ok: false, error: friendly(error.message) };
    if (!inserted) return { ok: false, error: "You don't have permission to do that." };
    negotiationId = (inserted as { id: string }).id;
  }

  // Replace the line rates (full set is always sent). Upsert keyed on the unique
  // (negotiation_id, bid_item_id); the DB trigger recomputes negotiated_amount.
  if (items.length > 0) {
    const rows = items.map((it) => ({
      negotiation_id: negotiationId,
      bid_item_id: it.bid_item_id,
      boq_item_id: it.boq_item_id,
      negotiated_rate: it.negotiated_rate,
      remarks: it.remarks,
    }));
    const { error } = await supabase
      .from("tender_negotiation_items")
      .upsert(rows, { onConflict: "negotiation_id,bid_item_id" });
    if (error) return { ok: false, error: friendly(error.message) };
  }

  // Snapshot this save as a new immutable version (negotiation history). The
  // negotiated subtotal comes from the DB-computed negotiated_amount (rate × qty)
  // so the stored total can't be spoofed; the lump-sum is then taken off it.
  const { data: amtRows } = await supabase
    .from("tender_negotiation_items")
    .select("negotiated_amount")
    .eq("negotiation_id", negotiationId);
  const subtotal = ((amtRows as { negotiated_amount: number }[] | null) ?? []).reduce(
    (s, r) => s + Number(r.negotiated_amount),
    0,
  );
  const negotiatedTotal = Math.max(0, round2(subtotal - overall_discount_amount));

  const { data: lastVer } = await supabase
    .from("tender_negotiation_versions")
    .select("version_number")
    .eq("negotiation_id", negotiationId)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  const nextVersion =
    ((lastVer as { version_number: number } | null)?.version_number ?? 0) + 1;

  // History is best-effort: a failed snapshot must not fail the save itself.
  const { error: verError } = await supabase
    .from("tender_negotiation_versions")
    .insert({
      negotiation_id: negotiationId,
      version_number: nextVersion,
      overall_discount_pct,
      overall_discount_amount,
      negotiated_total: negotiatedTotal,
      notes,
      snapshot_data: { overall_discount_pct, overall_discount_amount, notes, items },
      created_by: userId,
    });
  if (verError) console.error("[negotiation] version snapshot failed:", verError.message);

  revalidatePath(`/negotiations/${tender_id}`);
  revalidatePath("/negotiations");
  revalidatePath(`/tenders/${tender_id}`);
  return { ok: true, negotiation_id: negotiationId };
}

// ---------------------------------------------------------------------------
// SET STATUS — finalize (lock) or re-open a negotiation.
// ---------------------------------------------------------------------------
export async function setNegotiationStatusAction(input: unknown): Promise<ActionResult> {
  const { userId } = await requireRole([...CAN_NEGOTIATE]);

  const parsed = setNegotiationStatusSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const { negotiation_id, status } = parsed.data;

  const supabase = createClient();
  const { data: negRow } = await supabase
    .from("tender_negotiations")
    .select("id, tender_id")
    .eq("id", negotiation_id)
    .maybeSingle();
  const neg = negRow as { id: string; tender_id: string } | null;
  if (!neg) return { ok: false, error: "You don't have access to this negotiation." };

  const { error } = await supabase
    .from("tender_negotiations")
    .update(
      status === "finalized"
        ? { status, finalized_by: userId, finalized_at: new Date().toISOString() }
        : { status, finalized_by: null, finalized_at: null },
    )
    .eq("id", negotiation_id)
    .select("id");

  if (error) return { ok: false, error: friendly(error.message) };

  revalidatePath(`/negotiations/${neg.tender_id}`);
  revalidatePath("/negotiations");
  revalidatePath(`/tenders/${neg.tender_id}`);
  return { ok: true };
}
