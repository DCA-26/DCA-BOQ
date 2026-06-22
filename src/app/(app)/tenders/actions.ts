"use server";

import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { logActivity } from "@/lib/audit";
import { formatDate } from "@/lib/format";
import { notifyTenderInvitation } from "@/lib/notifications";
import {
  createTenderSchema,
  updateTenderSchema,
  publishTenderSchema,
  inviteContractorsSchema,
  removeInvitationSchema,
  tenderIdSchema,
  type TenderStatus,
} from "@/lib/validations/tender";
import { addVendorSchema } from "@/lib/validations/vendor";

// =============================================================================
// Tender actions (Step 10): create from a client-approved BOQ, edit (draft), invite
// contractors, publish, cancel, delete. Internal tool (admin/sr/jr with project
// access). RLS is the real boundary — tenders_insert needs is_internal AND
// has_project_access AND created_by=self; manages_tender gates update/invite.
// These actions re-check role and the exact tender status. Email #4 fires to each
// contractor on publish (and when inviting onto an already-published tender).
// =============================================================================

const CAN_MANAGE = ["admin", "sr_architect", "jr_architect"] as const;
// Inline vendor creation is account creation, so it's narrower than CAN_MANAGE:
// Admin + Sr. Architect only (product decision; CLAUDE.md §3).
const CAN_ADD_VENDOR = ["admin", "sr_architect"] as const;

export type ActionResult = { ok: true } | { ok: false; error: string };
type CreateResult = { ok: true; id: string } | { ok: false; error: string };
type DbClient = ReturnType<typeof createClient>;

function friendly(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("row-level") || m.includes("policy") || m.includes("permission")) {
    return "You don't have permission to do that.";
  }
  if (m.includes("registered")) {
    return "A user with that email already exists. Invite them from the existing list instead.";
  }
  if (m.includes("duplicate") || m.includes("unique")) {
    return "Some of those are already invited.";
  }
  return "Something went wrong. Please try again.";
}

// A URL-safe temporary password (~12 chars) for an inline-created vendor. Always
// satisfies the 8-char minimum; shown once to the creator to share securely.
function generateTempPassword(): string {
  return randomBytes(9).toString("base64url");
}

type LoadedTender = {
  id: string;
  status: TenderStatus;
  project_id: string;
  boq_id: string;
  tender_number: string | null;
  title: string;
  submission_deadline: string | null;
};

async function loadTender(
  supabase: DbClient,
  tenderId: string,
): Promise<{ ok: true; tender: LoadedTender } | { ok: false; error: string }> {
  const { data } = await supabase
    .from("tenders")
    .select(
      "id, status, project_id, boq_id, tender_number, title, submission_deadline",
    )
    .eq("id", tenderId)
    .maybeSingle();
  if (!data) return { ok: false, error: "You don't have access to this tender." };
  return { ok: true, tender: data as LoadedTender };
}

// Send invitation emails (#4) to a set of contractors and stamp email_sent_at.
// Best-effort: a send failure leaves email_sent_at null for the cron to retry.
async function sendInvitations(
  supabase: DbClient,
  tender: LoadedTender,
  contractorIds: string[],
): Promise<void> {
  if (contractorIds.length === 0) return;

  const [{ data: project }, { data: profiles }, { data: invites }] =
    await Promise.all([
      supabase.from("projects").select("name").eq("id", tender.project_id).maybeSingle(),
      supabase
        .from("profiles")
        .select("id, email, full_name")
        .in("id", contractorIds),
      supabase
        .from("tender_invitations")
        .select("id, contractor_id")
        .eq("tender_id", tender.id)
        .in("contractor_id", contractorIds),
    ]);

  const projectName = (project as { name: string } | null)?.name ?? "Project";
  const inviteByContractor = new Map<string, string>();
  for (const inv of (invites as { id: string; contractor_id: string }[] | null) ?? []) {
    inviteByContractor.set(inv.contractor_id, inv.id);
  }
  const deadline = tender.submission_deadline
    ? formatDate(tender.submission_deadline)
    : null;

  for (const c of (profiles as { id: string; email: string; full_name: string }[] | null) ?? []) {
    const { emailSent } = await notifyTenderInvitation({
      tenderId: tender.id,
      tenderNumber: tender.tender_number,
      title: tender.title,
      projectName,
      deadline,
      contractor: c,
    });
    const invId = inviteByContractor.get(c.id);
    if (emailSent && invId) {
      await supabase
        .from("tender_invitations")
        .update({ email_sent_at: new Date().toISOString() })
        .eq("id", invId);
    }
  }
}

// ---------------------------------------------------------------------------
// CREATE — from a FINALIZED BOQ. project_id is derived from the BOQ.
// ---------------------------------------------------------------------------
export async function createTenderAction(input: unknown): Promise<CreateResult> {
  const { userId } = await requireRole([...CAN_MANAGE]);

  const parsed = createTenderSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { boq_id, ...fields } = parsed.data;

  const supabase = createClient();

  // The BOQ must be visible to the user and client-approved.
  const { data: boq } = await supabase
    .from("boqs")
    .select("id, status, project_id")
    .eq("id", boq_id)
    .maybeSingle();
  if (!boq) return { ok: false, error: "You don't have access to that BOQ." };
  if ((boq as { status: string }).status !== "client_approved") {
    return { ok: false, error: "A tender can only be raised from a client-approved BOQ." };
  }

  const { data, error } = await supabase
    .from("tenders")
    .insert({
      boq_id,
      project_id: (boq as { project_id: string }).project_id,
      title: fields.title,
      description: fields.description,
      site_visit_required: fields.site_visit_required,
      bid_bond_required: fields.bid_bond_required,
      bid_bond_amount: fields.bid_bond_amount,
      terms_conditions: fields.terms_conditions,
      created_by: userId,
      status: "draft",
    })
    .select("id")
    .maybeSingle();

  if (error) return { ok: false, error: friendly(error.message) };
  if (!data) return { ok: false, error: "You don't have permission to do that." };

  revalidatePath("/tenders");
  return { ok: true, id: (data as { id: string }).id };
}

// ---------------------------------------------------------------------------
// UPDATE — edit a DRAFT tender's fields.
// ---------------------------------------------------------------------------
export async function updateTenderAction(input: unknown): Promise<ActionResult> {
  await requireRole([...CAN_MANAGE]);

  const parsed = updateTenderSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { id, ...fields } = parsed.data;

  const supabase = createClient();
  const loaded = await loadTender(supabase, id);
  if (!loaded.ok) return loaded;
  if (loaded.tender.status !== "draft") {
    return { ok: false, error: "Only a draft tender can be edited." };
  }

  const { data, error } = await supabase
    .from("tenders")
    .update({
      title: fields.title,
      description: fields.description,
      site_visit_required: fields.site_visit_required,
      bid_bond_required: fields.bid_bond_required,
      bid_bond_amount: fields.bid_bond_amount,
      terms_conditions: fields.terms_conditions,
    })
    .eq("id", id)
    .eq("status", "draft")
    .select("id");

  if (error) return { ok: false, error: friendly(error.message) };
  if (!data || data.length === 0) {
    return { ok: false, error: "You don't have permission to edit this tender." };
  }

  revalidatePath(`/tenders/${id}`);
  revalidatePath("/tenders");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// INVITE — add contractors. Allowed while draft or published. Only active
// contractor accounts may be invited. Duplicates are skipped. If the tender is
// already published, newly invited contractors get the invitation email now.
// ---------------------------------------------------------------------------
export async function inviteContractorsAction(input: unknown): Promise<ActionResult> {
  const { userId } = await requireRole([...CAN_MANAGE]);

  const parsed = inviteContractorsSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { tender_id, contractor_ids } = parsed.data;

  const supabase = createClient();
  const loaded = await loadTender(supabase, tender_id);
  if (!loaded.ok) return loaded;
  const tender = loaded.tender;
  if (tender.status !== "draft" && tender.status !== "published") {
    return { ok: false, error: "You can only invite contractors to a draft or published tender." };
  }

  // Keep only active contractor accounts (internal staff can read profiles).
  const { data: validRows } = await supabase
    .from("profiles")
    .select("id")
    .eq("role", "contractor")
    .eq("is_active", true)
    .in("id", contractor_ids);
  const valid = ((validRows as { id: string }[] | null) ?? []).map((r) => r.id);
  if (valid.length === 0) {
    return { ok: false, error: "None of those are active contractor accounts." };
  }

  // Skip ones already invited.
  const { data: existing } = await supabase
    .from("tender_invitations")
    .select("contractor_id")
    .eq("tender_id", tender_id);
  const already = new Set(
    ((existing as { contractor_id: string }[] | null) ?? []).map((r) => r.contractor_id),
  );
  const toAdd = valid.filter((id) => !already.has(id));
  if (toAdd.length === 0) {
    return { ok: false, error: "Those contractors are already invited." };
  }

  const { error } = await supabase.from("tender_invitations").insert(
    toAdd.map((contractor_id) => ({
      tender_id,
      contractor_id,
      invited_by: userId,
    })),
  );
  if (error) return { ok: false, error: friendly(error.message) };

  // If already live, email the new invitees now.
  if (tender.status === "published") {
    await sendInvitations(supabase, tender, toAdd);
  }

  revalidatePath(`/tenders/${tender_id}`);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// ADD VENDOR — create a brand-new contractor account AND invite it to this
// tender in one step (Admin + Sr. Architect only). Creation goes through the
// service-role admin client after the role re-check; the invite uses the RLS
// client so manages_tender + invited_by=self still hold. Returns a one-time
// temporary password for the creator to share securely.
// ---------------------------------------------------------------------------
export type AddVendorResult =
  | { ok: true; tempPassword: string; vendorName: string }
  | { ok: false; error: string };

export async function addVendorAction(input: unknown): Promise<AddVendorResult> {
  const { userId, profile } = await requireRole([...CAN_ADD_VENDOR]);

  const parsed = addVendorSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { tender_id, full_name, email, company_name, specializations } = parsed.data;

  const supabase = createClient();
  const loaded = await loadTender(supabase, tender_id);
  if (!loaded.ok) return loaded;
  const tender = loaded.tender;
  if (tender.status !== "draft" && tender.status !== "published") {
    return { ok: false, error: "You can only add vendors to a draft or published tender." };
  }

  const admin = createAdminClient();
  const tempPassword = generateTempPassword();

  // 1) Auth user (email pre-confirmed; the architect vouches for the account).
  const { data: created, error: authErr } = await admin.auth.admin.createUser({
    email,
    password: tempPassword,
    email_confirm: true,
    user_metadata: { full_name },
  });
  if (authErr || !created.user) {
    return { ok: false, error: friendly(authErr?.message ?? "create failed") };
  }
  const vendorId = created.user.id;

  // 2) Matching contractor profile. Roll back the auth user on failure so the
  //    email can be reused (mirrors the Admin create-user flow).
  const { error: profileErr } = await admin.from("profiles").insert({
    id: vendorId,
    full_name,
    email,
    role: "contractor",
    company_name,
    specializations,
    is_active: true,
  });
  if (profileErr) {
    await admin.auth.admin.deleteUser(vendorId);
    return { ok: false, error: friendly(profileErr.message) };
  }

  // 3) Invite them to this tender (RLS client: invited_by = self).
  const { error: invErr } = await supabase.from("tender_invitations").insert({
    tender_id,
    contractor_id: vendorId,
    invited_by: userId,
  });
  if (invErr) {
    // The account exists and is reusable; only the invite failed. Keep the
    // account (it shows up in the existing list) and report the partial result.
    return {
      ok: false,
      error: "Vendor account created, but adding them to this tender failed. Invite them from the list.",
    };
  }

  // 4) If the tender is already live, email the new invitee now (trigger #4).
  if (tender.status === "published") {
    await sendInvitations(supabase, tender, [vendorId]);
  }

  await logActivity(supabase, {
    action: "user_created",
    performedBy: userId,
    performedByName: profile.full_name,
    entityType: "user",
    entityId: vendorId,
    details: `Added vendor ${full_name} (contractor) and invited to a tender`,
  });

  revalidatePath(`/tenders/${tender_id}`);
  return { ok: true, tempPassword, vendorName: full_name };
}

// ---------------------------------------------------------------------------
// REMOVE INVITATION — only while the tender is still a draft.
// ---------------------------------------------------------------------------
export async function removeInvitationAction(input: unknown): Promise<ActionResult> {
  await requireRole([...CAN_MANAGE]);

  const parsed = removeInvitationSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const { tender_id, invitation_id } = parsed.data;

  const supabase = createClient();
  const loaded = await loadTender(supabase, tender_id);
  if (!loaded.ok) return loaded;
  if (loaded.tender.status !== "draft") {
    return { ok: false, error: "Contractors can't be removed once the tender is published." };
  }

  const { data, error } = await supabase
    .from("tender_invitations")
    .delete()
    .eq("id", invitation_id)
    .eq("tender_id", tender_id)
    .select("id");

  if (error) return { ok: false, error: friendly(error.message) };
  if (!data || data.length === 0) {
    return { ok: false, error: "You don't have permission to do that." };
  }

  revalidatePath(`/tenders/${tender_id}`);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// PUBLISH — draft → published. Requires ≥1 invited contractor and a future
// deadline. Emails every invited contractor (trigger #4).
// ---------------------------------------------------------------------------
export async function publishTenderAction(input: unknown): Promise<ActionResult> {
  await requireRole([...CAN_MANAGE]);

  const parsed = publishTenderSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { id, submission_deadline } = parsed.data;

  const supabase = createClient();
  const loaded = await loadTender(supabase, id);
  if (!loaded.ok) return loaded;
  if (loaded.tender.status !== "draft") {
    return { ok: false, error: "This tender has already been published." };
  }

  const { count } = await supabase
    .from("tender_invitations")
    .select("id", { count: "exact", head: true })
    .eq("tender_id", id);
  if (!count || count === 0) {
    return { ok: false, error: "Invite at least one contractor before publishing." };
  }

  const iso = new Date(submission_deadline).toISOString();
  const { data, error } = await supabase
    .from("tenders")
    .update({ status: "published", submission_deadline: iso })
    .eq("id", id)
    .eq("status", "draft")
    .select("id");

  if (error) return { ok: false, error: friendly(error.message) };
  if (!data || data.length === 0) {
    return { ok: false, error: "You don't have permission to publish this tender." };
  }

  // Email all invited contractors. Re-load to carry the new deadline.
  const refreshed = await loadTender(supabase, id);
  if (refreshed.ok) {
    const { data: invRows } = await supabase
      .from("tender_invitations")
      .select("contractor_id")
      .eq("tender_id", id);
    const contractorIds = ((invRows as { contractor_id: string }[] | null) ?? []).map(
      (r) => r.contractor_id,
    );
    await sendInvitations(supabase, refreshed.tender, contractorIds);
  }

  revalidatePath(`/tenders/${id}`);
  revalidatePath("/tenders");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// CANCEL — published → cancelled.
// ---------------------------------------------------------------------------
export async function cancelTenderAction(input: unknown): Promise<ActionResult> {
  await requireRole([...CAN_MANAGE]);

  const parsed = tenderIdSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const { id } = parsed.data;

  const supabase = createClient();
  const loaded = await loadTender(supabase, id);
  if (!loaded.ok) return loaded;
  if (loaded.tender.status !== "published") {
    return { ok: false, error: "Only a published tender can be cancelled." };
  }

  const { data, error } = await supabase
    .from("tenders")
    .update({ status: "cancelled" })
    .eq("id", id)
    .eq("status", "published")
    .select("id");

  if (error) return { ok: false, error: friendly(error.message) };
  if (!data || data.length === 0) {
    return { ok: false, error: "You don't have permission to cancel this tender." };
  }

  revalidatePath(`/tenders/${id}`);
  revalidatePath("/tenders");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// DELETE — a draft tender only (RLS: owns_project AND status='draft').
// ---------------------------------------------------------------------------
export async function deleteTenderAction(input: unknown): Promise<ActionResult> {
  await requireRole([...CAN_MANAGE]);

  const parsed = tenderIdSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const { id } = parsed.data;

  const supabase = createClient();
  const { data, error } = await supabase
    .from("tenders")
    .delete()
    .eq("id", id)
    .eq("status", "draft")
    .select("id");

  if (error) return { ok: false, error: friendly(error.message) };
  if (!data || data.length === 0) {
    return { ok: false, error: "Only a draft tender can be deleted, by the project owner." };
  }

  revalidatePath("/tenders");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// MARK VIEWED — a contractor opening the tender stamps their invitation. Best-
// effort; called from the contractor detail view. RLS: contractor_id = self.
// ---------------------------------------------------------------------------
export async function markTenderViewedAction(input: unknown): Promise<ActionResult> {
  await requireRole(["contractor"]);

  const parsed = tenderIdSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const { id } = parsed.data;

  const supabase = createClient();
  // Only advance from 'invited' → 'viewed' (don't clobber a submitted/declined).
  await supabase
    .from("tender_invitations")
    .update({ status: "viewed", viewed_at: new Date().toISOString() })
    .eq("tender_id", id)
    .eq("status", "invited");

  return { ok: true };
}
