import "server-only";

import type { createClient } from "@/lib/supabase/server";

// =============================================================================
// Audit writers (Change 2). Two append-only feeds:
//   approval_history — one row per BOQ status transition (workflow timeline,
//                      shown in the approval panel — Change 8).
//   activity_log     — org-wide audit feed (Activity page, Admin only — §11).
//
// Both are BEST-EFFORT: a logging failure must never undo or fail the user's
// real action (the status change / project create already succeeded). We swallow
// errors and console.error them. Inserts go through the caller's RLS-scoped
// client; the policies require performed_by = auth.uid() + the relevant access.
// =============================================================================

type DbClient = ReturnType<typeof createClient>;

// approval_history.action vocabulary (CLAUDE.md §6).
export type ApprovalAction =
  | "created"
  | "submitted"
  | "resubmitted"
  | "sr_approved"
  | "sr_rejected"
  | "dispatched"
  | "client_approved"
  | "client_revision";

// activity_log.action vocabulary (CLAUDE.md §7).
export type ActivityAction =
  | "project_created"
  | "project_status_changed"
  | "team_member_added"
  | "team_member_removed"
  | "user_created"
  | "boq_created"
  | "boq_status_changed"
  | "tender_created"
  | "bid_submitted"
  | "system_setup";

// ---------------------------------------------------------------------------
// recordApproval — append a BOQ transition to approval_history. version_number
// is resolved from the latest boq_versions snapshot unless caller passes one.
// ---------------------------------------------------------------------------
export async function recordApproval(
  supabase: DbClient,
  params: {
    boqId: string;
    action: ApprovalAction;
    performedBy: string;
    performedByName: string | null;
    fromStatus: string;
    toStatus: string;
    notes?: string | null;
    versionNumber?: number | null;
  },
): Promise<void> {
  try {
    let versionNumber = params.versionNumber ?? null;
    if (versionNumber === null) {
      const { data: latest } = await supabase
        .from("boq_versions")
        .select("version_number")
        .eq("boq_id", params.boqId)
        .order("version_number", { ascending: false })
        .limit(1)
        .maybeSingle();
      versionNumber =
        (latest as { version_number: number } | null)?.version_number ?? null;
    }

    const { error } = await supabase.from("approval_history").insert({
      boq_id: params.boqId,
      action: params.action,
      performed_by: params.performedBy,
      performed_by_name: params.performedByName,
      notes: params.notes ?? null,
      version_number: versionNumber,
      from_status: params.fromStatus,
      to_status: params.toStatus,
    });
    if (error) console.error("recordApproval: insert failed", error);
  } catch (e) {
    console.error("recordApproval: unexpected error", e);
  }
}

// ---------------------------------------------------------------------------
// logActivity — append an entry to the org-wide activity_log.
// ---------------------------------------------------------------------------
export async function logActivity(
  supabase: DbClient,
  params: {
    action: ActivityAction;
    performedBy: string;
    performedByName: string | null;
    entityType?: string | null;
    entityId?: string | null;
    details?: string | null;
    projectId?: string | null;
  },
): Promise<void> {
  try {
    const { error } = await supabase.from("activity_log").insert({
      action: params.action,
      entity_type: params.entityType ?? null,
      entity_id: params.entityId ?? null,
      performed_by: params.performedBy,
      performed_by_name: params.performedByName,
      details: params.details ?? null,
      project_id: params.projectId ?? null,
    });
    if (error) console.error("logActivity: insert failed", error);
  } catch (e) {
    console.error("logActivity: unexpected error", e);
  }
}
