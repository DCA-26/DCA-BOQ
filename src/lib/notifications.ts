import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import {
  EMAIL_FROM,
  RESEND_API_KEY,
  SITE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
  SUPABASE_URL,
} from "@/lib/env";

// =============================================================================
// Server-side notification + transactional-email helpers (CLAUDE.md §8).
//
// In-app notifications are written with the service-role client because the
// `notifications` table has NO authenticated INSERT policy (migration 9): rows
// are created only by trusted server code when events fire. Email is relayed to
// the `send-email` Edge Function (best-effort). Everything here is designed to
// NEVER throw into a caller — a failed notification or email must not roll back
// the business transaction that triggered it. We record email_sent accurately
// so the retry/alert cron (Step 16) can pick up the failures.
// =============================================================================

const BRAND = "Design Consultant Architect (DCA)";

type EmailMessage = {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
};

// Enqueue a message into the durable outbox for the retry cron (Step 16). Used
// only when an inline send fails, so failed mail isn't lost (§8: retry 3× / 15
// min, alert Admin on final failure — done by process-email-outbox). Best-effort:
// if even the enqueue fails (e.g. no service-role env), we just log.
async function enqueueEmail(msg: EmailMessage): Promise<void> {
  try {
    const admin = createAdminClient();
    const to = Array.isArray(msg.to) ? msg.to : [msg.to];
    await admin.from("email_outbox").insert({
      to_addresses: to,
      subject: msg.subject,
      html: msg.html,
      text: msg.text ?? null,
      status: "pending",
    });
  } catch (err) {
    console.error("enqueueEmail failed", err);
  }
}

// Send one message via the Resend HTTP API directly from the Next.js server.
// Returns whether Resend accepted it. Used when RESEND_API_KEY is set in the
// app's env — no Edge Function deploy required.
async function sendViaResend(apiKey: string, msg: EmailMessage): Promise<boolean> {
  try {
    const to = Array.isArray(msg.to) ? msg.to : [msg.to];
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: EMAIL_FROM(),
        to,
        subject: msg.subject,
        html: msg.html,
        text: msg.text,
      }),
    });
    if (!res.ok) {
      console.error("sendViaResend: provider error", res.status, await res.text());
      return false;
    }
    return true;
  } catch (err) {
    console.error("sendViaResend: request failed", err);
    return false;
  }
}

// Best-effort email send. Returns whether the provider accepted the message.
// Preferred path: dispatch directly via Resend when RESEND_API_KEY is in the
// Next.js env. Otherwise relay through the send-email Edge Function (also
// Resend-backed). On any failure we enqueue the message into email_outbox so the
// retry cron can deliver it later; either way the caller records email_sent
// accurately and the in-app notification still stands.
export async function sendEmail(msg: EmailMessage): Promise<boolean> {
  // Direct Resend path (no Edge Function needed).
  const resendKey = RESEND_API_KEY();
  if (resendKey) {
    if (await sendViaResend(resendKey, msg)) return true;
    await enqueueEmail(msg);
    return false;
  }

  // Fallback: relay through the send-email Edge Function.
  let url: string;
  let key: string;
  try {
    url = `${SUPABASE_URL()}/functions/v1/send-email`;
    key = SUPABASE_SERVICE_ROLE_KEY();
  } catch {
    // Env not configured — can't send now; queue for the cron and report unsent.
    await enqueueEmail(msg);
    return false;
  }

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(msg),
    });
    if (!res.ok) {
      await enqueueEmail(msg);
      return false;
    }
    return true;
  } catch (err) {
    console.error("sendEmail: request failed", err);
    await enqueueEmail(msg);
    return false;
  }
}

// Look up an account by email (case-insensitive). Used to attach an in-app
// notification to a client/contractor who already has an account.
export async function findProfileByEmail(
  email: string,
): Promise<{ id: string; full_name: string; email: string; role: string } | null> {
  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from("profiles")
      .select("id, full_name, email, role")
      .ilike("email", email)
      .maybeSingle();
    return (data as { id: string; full_name: string; email: string; role: string } | null) ?? null;
  } catch (err) {
    console.error("findProfileByEmail failed", err);
    return null;
  }
}

type NotificationInput = {
  userId: string;
  type: string;
  title: string;
  message?: string | null;
  referenceId?: string | null;
  referenceType?: string | null;
  emailSent?: boolean;
};

// Write a single in-app notification. Swallows errors (logs) so it can't break
// the surrounding transition.
export async function createNotification(input: NotificationInput): Promise<void> {
  try {
    const admin = createAdminClient();
    await admin.from("notifications").insert({
      user_id: input.userId,
      type: input.type,
      title: input.title,
      message: input.message ?? null,
      reference_id: input.referenceId ?? null,
      reference_type: input.referenceType ?? null,
      email_sent: input.emailSent ?? false,
    });
  } catch (err) {
    console.error("createNotification failed", err);
  }
}

// ---------------------------------------------------------------------------
// Branded HTML template. Minimal inline styles for broad mail-client support.
// ---------------------------------------------------------------------------
function renderEmail(opts: {
  heading: string;
  intro: string;
  bodyLines?: string[];
  ctaLabel?: string;
  ctaUrl?: string;
}): { html: string; text: string } {
  const lines = (opts.bodyLines ?? [])
    .map((l) => `<p style="margin:0 0 12px;color:#334155;font-size:14px;line-height:1.6">${l}</p>`)
    .join("");

  const cta =
    opts.ctaLabel && opts.ctaUrl
      ? `<p style="margin:24px 0 0">
           <a href="${opts.ctaUrl}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:6px;font-size:14px;font-weight:600">${opts.ctaLabel}</a>
         </p>`
      : "";

  const html = `<!doctype html><html><body style="margin:0;background:#f1f5f9;padding:24px;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden">
      <div style="background:#0f172a;padding:16px 24px">
        <span style="color:#ffffff;font-size:15px;font-weight:700;letter-spacing:.3px">${BRAND}</span>
      </div>
      <div style="padding:24px">
        <h1 style="margin:0 0 12px;font-size:18px;color:#0f172a">${opts.heading}</h1>
        <p style="margin:0 0 16px;color:#334155;font-size:14px;line-height:1.6">${opts.intro}</p>
        ${lines}
        ${cta}
      </div>
      <div style="padding:16px 24px;border-top:1px solid #e2e8f0;color:#94a3b8;font-size:12px">
        This is an automated message from ${BRAND}. Please do not reply.
      </div>
    </div>
  </body></html>`;

  const textParts = [
    opts.heading,
    "",
    opts.intro,
    ...(opts.bodyLines ?? []),
    ...(opts.ctaLabel && opts.ctaUrl ? ["", `${opts.ctaLabel}: ${opts.ctaUrl}`] : []),
    "",
    `— ${BRAND}`,
  ];

  return { html, text: textParts.join("\n") };
}

// ---------------------------------------------------------------------------
// Trigger #1 (CLAUDE.md §8): BOQ dispatched to client.
//   Subject: [Action Required] BOQ Review — {project} | {boq_number}
// Emails the client and, if they have an account, drops an in-app notification.
// ---------------------------------------------------------------------------
export async function notifyBoqDispatched(opts: {
  boqId: string;
  boqNumber: string | null;
  title: string;
  projectName: string;
  clientEmail: string;
  clientName: string;
  validityDays: number | null;
  message: string | null;
}): Promise<{ emailSent: boolean }> {
  const ref = opts.boqNumber ?? opts.title;
  const link = `${SITE_URL()}/boqs/${opts.boqId}`;
  const subject = `[Action Required] BOQ Review — ${opts.projectName} | ${ref}`;

  const bodyLines: string[] = [
    `<strong>Project:</strong> ${opts.projectName}`,
    `<strong>BOQ:</strong> ${opts.title} (${ref})`,
  ];
  if (opts.validityDays) {
    bodyLines.push(`<strong>Valid for:</strong> ${opts.validityDays} day(s)`);
  }
  if (opts.message) {
    bodyLines.push(`<strong>Note from the team:</strong> ${opts.message}`);
  }
  bodyLines.push(
    "Please review the Bill of Quantities and either approve it or request changes with per-item remarks.",
  );

  const { html, text } = renderEmail({
    heading: "A BOQ is ready for your review",
    intro: `Dear ${opts.clientName}, the team at ${BRAND} has shared a Bill of Quantities for your approval.`,
    bodyLines,
    ctaLabel: "Review the BOQ",
    ctaUrl: link,
  });

  const emailSent = await sendEmail({ to: opts.clientEmail, subject, html, text });

  const client = await findProfileByEmail(opts.clientEmail);
  if (client) {
    await createNotification({
      userId: client.id,
      type: "boq_dispatched",
      title: `BOQ ready for your review — ${ref}`,
      message: `${opts.projectName}: please review and approve or request changes.`,
      referenceId: opts.boqId,
      referenceType: "boq",
      emailSent,
    });
  }

  return { emailSent };
}

// ---------------------------------------------------------------------------
// Internal recipients for client-driven events. Resolved with the admin client
// because the acting user is a client (no RLS read access to other profiles /
// the project team). All helpers swallow errors and return safe defaults.
// ---------------------------------------------------------------------------
type Recipient = { id: string; email: string; full_name: string };

// The project's owning Senior Architect (active only).
async function srArchitectRecipient(projectId: string): Promise<Recipient | null> {
  try {
    const admin = createAdminClient();
    const { data: proj } = await admin
      .from("projects")
      .select("sr_architect_id")
      .eq("id", projectId)
      .maybeSingle();
    const srId = (proj as { sr_architect_id: string | null } | null)?.sr_architect_id;
    if (!srId) return null;
    const { data } = await admin
      .from("profiles")
      .select("id, email, full_name, is_active")
      .eq("id", srId)
      .maybeSingle();
    const p = data as Recipient & { is_active: boolean } | null;
    if (!p || !p.is_active) return null;
    return { id: p.id, email: p.email, full_name: p.full_name };
  } catch (err) {
    console.error("srArchitectRecipient failed", err);
    return null;
  }
}

// The Sr Architect plus every assigned team member (distinct, active).
async function projectTeamRecipients(projectId: string): Promise<Recipient[]> {
  try {
    const admin = createAdminClient();
    const ids = new Set<string>();
    const sr = await srArchitectRecipient(projectId);
    if (sr) ids.add(sr.id);
    const { data: team } = await admin
      .from("project_team")
      .select("user_id")
      .eq("project_id", projectId);
    for (const t of (team as { user_id: string }[] | null) ?? []) ids.add(t.user_id);
    if (ids.size === 0) return [];
    const { data: profs } = await admin
      .from("profiles")
      .select("id, email, full_name, is_active")
      .in("id", [...ids]);
    return ((profs as (Recipient & { is_active: boolean })[] | null) ?? [])
      .filter((p) => p.is_active)
      .map((p) => ({ id: p.id, email: p.email, full_name: p.full_name }));
  } catch (err) {
    console.error("projectTeamRecipients failed", err);
    return [];
  }
}

// ---------------------------------------------------------------------------
// Trigger #2 (CLAUDE.md §8): Client approves BOQ.
//   To: sr_architect + team   Subject: BOQ Approved — {boq_number}
// ---------------------------------------------------------------------------
export async function notifyBoqApproved(opts: {
  boqId: string;
  boqNumber: string | null;
  title: string;
  projectId: string;
  projectName: string;
  clientName: string | null;
}): Promise<void> {
  const ref = opts.boqNumber ?? opts.title;
  const link = `${SITE_URL()}/boqs/${opts.boqId}`;
  const subject = `BOQ Approved — ${ref}`;
  const who = opts.clientName ?? "The client";

  const recipients = await projectTeamRecipients(opts.projectId);
  for (const r of recipients) {
    const { html, text } = renderEmail({
      heading: "A BOQ has been approved",
      intro: `Hi ${r.full_name}, ${who} has approved the Bill of Quantities for ${opts.projectName}.`,
      bodyLines: [
        `<strong>BOQ:</strong> ${opts.title} (${ref})`,
        "The BOQ is now approved and locked. You can raise a tender from it.",
      ],
      ctaLabel: "Open the BOQ",
      ctaUrl: link,
    });
    const emailSent = await sendEmail({ to: r.email, subject, html, text });
    await createNotification({
      userId: r.id,
      type: "boq_approved",
      title: `BOQ approved — ${ref}`,
      message: `${who} approved ${opts.title}. It is now approved and locked.`,
      referenceId: opts.boqId,
      referenceType: "boq",
      emailSent,
    });
  }
}

// ---------------------------------------------------------------------------
// Trigger #3 (CLAUDE.md §8): Client requests a revision.
//   To: sr_architect   Subject: Revision Requested — {boq_number}
// ---------------------------------------------------------------------------
export async function notifyBoqRevisionRequested(opts: {
  boqId: string;
  boqNumber: string | null;
  title: string;
  projectId: string;
  projectName: string;
  clientName: string | null;
  note: string;
  itemRemarkCount: number;
}): Promise<void> {
  const ref = opts.boqNumber ?? opts.title;
  const link = `${SITE_URL()}/boqs/${opts.boqId}`;
  const subject = `Revision Requested — ${ref}`;
  const who = opts.clientName ?? "The client";

  const sr = await srArchitectRecipient(opts.projectId);
  if (!sr) return;

  const bodyLines = [
    `<strong>BOQ:</strong> ${opts.title} (${ref})`,
    `<strong>Their note:</strong> ${opts.note}`,
  ];
  if (opts.itemRemarkCount > 0) {
    bodyLines.push(
      `They left ${opts.itemRemarkCount} per-item remark(s). Open the BOQ to review them.`,
    );
  }

  const { html, text } = renderEmail({
    heading: "A client has requested changes",
    intro: `Hi ${sr.full_name}, ${who} has requested a revision to the Bill of Quantities for ${opts.projectName}.`,
    bodyLines,
    ctaLabel: "Review the request",
    ctaUrl: link,
  });

  const emailSent = await sendEmail({ to: sr.email, subject, html, text });
  await createNotification({
    userId: sr.id,
    type: "boq_revision_requested",
    title: `Revision requested — ${ref}`,
    message: opts.note,
    referenceId: opts.boqId,
    referenceType: "boq",
    emailSent,
  });
}

// ---------------------------------------------------------------------------
// Trigger #4 (CLAUDE.md §8): Tender invitation to a contractor.
//   To: contractor   Subject: You are Invited to Bid — {tender_number}
// One contractor per call; the publish/invite action loops and records
// email_sent_at per invitation. The contractor already has an account (Admin
// pre-creates them), so an in-app notification is always written.
// ---------------------------------------------------------------------------
export async function notifyTenderInvitation(opts: {
  tenderId: string;
  tenderNumber: string | null;
  title: string;
  projectName: string;
  deadline: string | null; // pre-formatted, or null
  contractor: { id: string; email: string; full_name: string };
}): Promise<{ emailSent: boolean }> {
  const ref = opts.tenderNumber ?? opts.title;
  const link = `${SITE_URL()}/tenders/${opts.tenderId}`;
  const subject = `You are Invited to Bid — ${ref}`;

  const bodyLines: string[] = [
    `<strong>Tender:</strong> ${opts.title} (${ref})`,
    `<strong>Project:</strong> ${opts.projectName}`,
  ];
  if (opts.deadline) {
    bodyLines.push(`<strong>Submission deadline:</strong> ${opts.deadline}`);
  }
  bodyLines.push(
    "Open the tender to review the scope of work and submit your bid.",
  );

  const { html, text } = renderEmail({
    heading: "You're invited to submit a bid",
    intro: `Dear ${opts.contractor.full_name}, ${BRAND} invites you to bid on the following tender.`,
    bodyLines,
    ctaLabel: "View the tender",
    ctaUrl: link,
  });

  const emailSent = await sendEmail({
    to: opts.contractor.email,
    subject,
    html,
    text,
  });

  await createNotification({
    userId: opts.contractor.id,
    type: "tender_invitation",
    title: `Invitation to bid — ${ref}`,
    message: `${opts.projectName}: you've been invited to submit a bid.`,
    referenceId: opts.tenderId,
    referenceType: "tender",
    emailSent,
  });

  return { emailSent };
}

// ---------------------------------------------------------------------------
// Trigger #5 (CLAUDE.md §8): Bid submitted — confirmation to the contractor.
//   To: contractor   Subject: Bid Submitted — {tender_number}
// Fired from the submit action; the contractor is the acting user. Never throws
// (best-effort) so a failed confirmation can't roll back the locked submission.
// ---------------------------------------------------------------------------
export async function notifyBidSubmitted(opts: {
  tenderId: string;
  tenderNumber: string | null;
  title: string;
  projectName: string;
  contractor: { id: string; email: string; full_name: string };
}): Promise<void> {
  const ref = opts.tenderNumber ?? opts.title;
  const link = `${SITE_URL()}/tenders/${opts.tenderId}`;
  const subject = `Bid Submitted — ${ref}`;

  const { html, text } = renderEmail({
    heading: "Your bid has been submitted",
    intro: `Dear ${opts.contractor.full_name}, we've received your bid for the following tender.`,
    bodyLines: [
      `<strong>Tender:</strong> ${opts.title} (${ref})`,
      `<strong>Project:</strong> ${opts.projectName}`,
      "Your bid is now locked and under evaluation. We'll be in touch with the outcome.",
    ],
    ctaLabel: "View the tender",
    ctaUrl: link,
  });

  const emailSent = await sendEmail({
    to: opts.contractor.email,
    subject,
    html,
    text,
  });

  await createNotification({
    userId: opts.contractor.id,
    type: "bid_submitted",
    title: `Bid submitted — ${ref}`,
    message: `${opts.projectName}: your bid is locked and under evaluation.`,
    referenceId: opts.tenderId,
    referenceType: "tender",
    emailSent,
  });
}

// ---------------------------------------------------------------------------
// Negotiation notifications (Step 12). In-app AND email (every notification is
// mirrored to mail). Both are best-effort and never throw into the resolving
// transaction.
// ---------------------------------------------------------------------------

// A contractor proposed a rate change — notify the project's owning Sr Architect.
// Looked up with the admin client because the acting contractor has no RLS read
// on the project / the Sr's profile.
export async function notifyAmendmentRequested(opts: {
  tenderId: string;
  tenderNumber: string | null;
  title: string;
  projectId: string;
  itemName: string;
  contractorName: string;
}): Promise<void> {
  const ref = opts.tenderNumber ?? opts.title;
  const link = `${SITE_URL()}/tenders/${opts.tenderId}`;
  const sr = await srArchitectRecipient(opts.projectId);
  if (!sr) return;

  let projectName = "a project";
  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from("projects")
      .select("name")
      .eq("id", opts.projectId)
      .maybeSingle();
    projectName = (data as { name: string } | null)?.name ?? projectName;
  } catch (err) {
    console.error("notifyAmendmentRequested: project lookup failed", err);
  }

  const { html, text } = renderEmail({
    heading: "A contractor has requested a rate negotiation",
    intro: `Hi ${sr.full_name}, ${opts.contractorName} has proposed a new rate during the bid window for ${projectName}.`,
    bodyLines: [
      `<strong>Tender:</strong> ${opts.title} (${ref})`,
      `<strong>Item:</strong> ${opts.itemName}`,
      "Open the tender to review the proposal and accept or decline it.",
    ],
    ctaLabel: "Review the request",
    ctaUrl: link,
  });
  const emailSent = await sendEmail({
    to: sr.email,
    subject: `Rate Negotiation Requested — ${ref}`,
    html,
    text,
  });

  await createNotification({
    userId: sr.id,
    type: "amendment_requested",
    title: `Rate negotiation requested — ${ref}`,
    message: `${opts.contractorName} proposed a new rate for "${opts.itemName}" on ${projectName}.`,
    referenceId: opts.tenderId,
    referenceType: "tender",
    emailSent,
  });
}

// An Sr/Admin accepted or declined a proposal — notify the requesting contractor.
// contractorId is the requester's profile id (= their auth uid), so the in-app
// notification can be written directly; the email address is resolved with the
// admin client (the acting Sr has no RLS read on the contractor's profile).
export async function notifyAmendmentResolved(opts: {
  tenderId: string;
  tenderNumber: string | null;
  title: string;
  contractorId: string;
  itemName: string;
  decision: "accepted" | "declined";
  srNote: string | null;
}): Promise<void> {
  const ref = opts.tenderNumber ?? opts.title;
  const link = `${SITE_URL()}/tenders/${opts.tenderId}`;
  const verb = opts.decision === "accepted" ? "accepted" : "declined";
  const note = opts.srNote ? ` Note: ${opts.srNote}` : "";

  // Resolve the contractor's email/name to mirror the notification to mail.
  let contractor: { email: string; full_name: string } | null = null;
  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from("profiles")
      .select("email, full_name, is_active")
      .eq("id", opts.contractorId)
      .maybeSingle();
    const p = data as { email: string; full_name: string; is_active: boolean } | null;
    if (p && p.is_active) contractor = { email: p.email, full_name: p.full_name };
  } catch (err) {
    console.error("notifyAmendmentResolved: contractor lookup failed", err);
  }

  let emailSent = false;
  if (contractor) {
    const { html, text } = renderEmail({
      heading: `Your rate proposal was ${verb}`,
      intro: `Dear ${contractor.full_name}, a Senior Architect has ${verb} your proposed rate.`,
      bodyLines: [
        `<strong>Tender:</strong> ${opts.title} (${ref})`,
        `<strong>Item:</strong> ${opts.itemName}`,
        ...(opts.srNote ? [`<strong>Note:</strong> ${opts.srNote}`] : []),
      ],
      ctaLabel: "View the tender",
      ctaUrl: link,
    });
    emailSent = await sendEmail({
      to: contractor.email,
      subject: `Rate Negotiation ${verb.charAt(0).toUpperCase() + verb.slice(1)} — ${ref}`,
      html,
      text,
    });
  }

  await createNotification({
    userId: opts.contractorId,
    type: "amendment_resolved",
    title: `Rate negotiation ${verb} — ${ref}`,
    message: `Your proposed rate for "${opts.itemName}" was ${verb}.${note}`,
    referenceId: opts.tenderId,
    referenceType: "tender",
    emailSent,
  });
}

// ---------------------------------------------------------------------------
// Award notifications (Step 14). CLAUDE.md §8 "Plus award emails": LOI + rates
// PDF to the L1 contractor; a "tender closed" note to every other invited
// contractor. These ARE email triggers (the award addendum), so email + in-app,
// best-effort. Recipient contact details are passed in by the award action,
// which loads them with its (internal) RLS session.
// ---------------------------------------------------------------------------

// To the winning (L1) contractor: the Letter of Intent + a deep link to download
// the branded LOI / rate schedule.
export async function notifyTenderAwarded(opts: {
  tenderId: string;
  tenderNumber: string | null;
  title: string;
  projectName: string;
  contractor: { id: string; email: string; full_name: string };
}): Promise<{ emailSent: boolean }> {
  const ref = opts.tenderNumber ?? opts.title;
  const tenderLink = `${SITE_URL()}/tenders/${opts.tenderId}`;
  const loiLink = `${SITE_URL()}/api/tenders/${opts.tenderId}/loi/export?format=pdf`;
  const subject = `[Award] Letter of Intent — ${ref}`;

  const { html, text } = renderEmail({
    heading: "Congratulations — your bid has been accepted",
    intro: `Dear ${opts.contractor.full_name}, ${BRAND} is pleased to award you the following tender as the lowest qualified bidder (L1).`,
    bodyLines: [
      `<strong>Tender:</strong> ${opts.title} (${ref})`,
      `<strong>Project:</strong> ${opts.projectName}`,
      `Your Letter of Intent and awarded rate schedule are available to download. A formal contract will follow.`,
      `<strong>Download your LOI:</strong> <a href="${loiLink}">${loiLink}</a>`,
    ],
    ctaLabel: "View the tender",
    ctaUrl: tenderLink,
  });

  const emailSent = await sendEmail({
    to: opts.contractor.email,
    subject,
    html,
    text,
  });

  await createNotification({
    userId: opts.contractor.id,
    type: "tender_awarded",
    title: `Tender awarded to you — ${ref}`,
    message: `${opts.projectName}: you've been awarded this tender. Download your Letter of Intent.`,
    referenceId: opts.tenderId,
    referenceType: "tender",
    emailSent,
  });

  return { emailSent };
}

// To each non-winning invited contractor: the tender is closed.
export async function notifyTenderClosed(opts: {
  tenderId: string;
  tenderNumber: string | null;
  title: string;
  projectName: string;
  contractor: { id: string; email: string; full_name: string };
}): Promise<{ emailSent: boolean }> {
  const ref = opts.tenderNumber ?? opts.title;
  const link = `${SITE_URL()}/tenders/${opts.tenderId}`;
  const subject = `Tender Closed — ${ref}`;

  const { html, text } = renderEmail({
    heading: "This tender has been awarded",
    intro: `Dear ${opts.contractor.full_name}, thank you for your interest in the following tender.`,
    bodyLines: [
      `<strong>Tender:</strong> ${opts.title} (${ref})`,
      `<strong>Project:</strong> ${opts.projectName}`,
      "The tender has now been awarded to another bidder and is closed. We appreciate your participation and look forward to working with you on future opportunities.",
    ],
    ctaLabel: "View the tender",
    ctaUrl: link,
  });

  const emailSent = await sendEmail({
    to: opts.contractor.email,
    subject,
    html,
    text,
  });

  await createNotification({
    userId: opts.contractor.id,
    type: "tender_closed",
    title: `Tender closed — ${ref}`,
    message: `${opts.projectName}: this tender has been awarded to another bidder.`,
    referenceId: opts.tenderId,
    referenceType: "tender",
    emailSent,
  });

  return { emailSent };
}
