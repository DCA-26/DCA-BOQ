// =============================================================================
// tender-reminders  (Supabase Edge Function, Deno runtime) — Step 16
// -----------------------------------------------------------------------------
// Email trigger #6 (CLAUDE.md §8): "Reminder: Bid Deadline Tomorrow". For every
// PUBLISHED tender whose submission_deadline is within the next 24h, emails each
// invited contractor who has NOT yet submitted a bid — once (deduped via
// tender_invitations.reminder_sent_at, added in migration 20260605000011).
// Scheduled hourly by pg_cron (see that migration's schedule block).
//
// Auth: caller presents the service-role key (pg_net/cron). The worker uses the
// service-role key to read across projects and stamp reminders.
// Deploy: `supabase functions deploy tender-reminders`.
// =============================================================================

// @ts-nocheck — runs on Deno (Edge), not in the Next.js TS project.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const BRAND = "Design Consultant Architect (DCA)";

Deno.serve(async (req: Request) => {
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) {
    return json({ ok: false, error: "Unauthorized" }, 401);
  }

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const siteUrl = Deno.env.get("SITE_URL") ?? "http://localhost:3000";
  if (!url || !serviceKey) {
    return json({ ok: false, error: "Server not configured" }, 500);
  }

  const supabase = createClient(url, serviceKey);
  const now = Date.now();
  const in24h = new Date(now + 24 * 60 * 60 * 1000).toISOString();
  const nowIso = new Date(now).toISOString();

  // Tenders closing within the next 24h.
  const { data: tenders, error } = await supabase
    .from("tenders")
    .select("id, tender_number, title, project_id, submission_deadline")
    .eq("status", "published")
    .gt("submission_deadline", nowIso)
    .lte("submission_deadline", in24h);

  if (error) return json({ ok: false, error: error.message }, 500);

  let reminded = 0;

  for (const t of tenders ?? []) {
    // Project name for the email body.
    const { data: proj } = await supabase
      .from("projects")
      .select("name")
      .eq("id", t.project_id)
      .maybeSingle();
    const projectName = proj?.name ?? "Project";

    // Invitations not yet reminded and not already submitted/declined.
    const { data: invites } = await supabase
      .from("tender_invitations")
      .select("id, contractor_id, status")
      .eq("tender_id", t.id)
      .is("reminder_sent_at", null)
      .not("status", "in", "(bid_submitted,declined)");

    for (const inv of invites ?? []) {
      // Double-check they haven't submitted a bid.
      const { count: submitted } = await supabase
        .from("vendor_bids")
        .select("id", { count: "exact", head: true })
        .eq("tender_id", t.id)
        .eq("contractor_id", inv.contractor_id)
        .eq("status", "submitted");
      if (submitted && submitted > 0) continue;

      const { data: prof } = await supabase
        .from("profiles")
        .select("email, full_name")
        .eq("id", inv.contractor_id)
        .maybeSingle();
      if (!prof?.email) continue;

      const ref = t.tender_number ?? t.title;
      const link = `${siteUrl}/tenders/${t.id}`;
      const deadline = new Date(t.submission_deadline);
      const { html, text } = renderReminder({
        name: prof.full_name ?? "Contractor",
        title: t.title,
        ref,
        projectName,
        deadline: deadline.toUTCString(),
        link,
      });

      // Send via the send-email function.
      let ok = false;
      try {
        const resp = await fetch(`${url}/functions/v1/send-email`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${serviceKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            to: prof.email,
            subject: `Reminder: Bid Deadline Tomorrow — ${ref}`,
            html,
            text,
          }),
        });
        ok = resp.ok;
      } catch (err) {
        console.error("tender-reminders: send failed", err);
      }

      // Stamp the invitation so we never remind twice (even if the send is queued
      // for retry — the outbox owns redelivery from here).
      await supabase
        .from("tender_invitations")
        .update({ reminder_sent_at: new Date().toISOString() })
        .eq("id", inv.id);

      // In-app reminder too.
      await supabase.from("notifications").insert({
        user_id: inv.contractor_id,
        type: "bid_reminder",
        title: `Bid deadline tomorrow — ${ref}`,
        message: `${projectName}: the bid deadline is within 24 hours.`,
        reference_id: t.id,
        reference_type: "tender",
        email_sent: ok,
      });

      reminded += 1;
    }
  }

  return json({ ok: true, tenders: (tenders ?? []).length, reminded }, 200);
});

function renderReminder(o: {
  name: string;
  title: string;
  ref: string;
  projectName: string;
  deadline: string;
  link: string;
}): { html: string; text: string } {
  const html = `<!doctype html><html><body style="margin:0;background:#f1f5f9;padding:24px;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif">
    <div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden">
      <div style="background:#0f172a;padding:16px 24px"><span style="color:#fff;font-size:15px;font-weight:700">${BRAND}</span></div>
      <div style="padding:24px">
        <h1 style="margin:0 0 12px;font-size:18px;color:#0f172a">Bid deadline tomorrow</h1>
        <p style="margin:0 0 16px;color:#334155;font-size:14px;line-height:1.6">Dear ${o.name}, this is a reminder that bidding closes soon for the tender below.</p>
        <p style="margin:0 0 12px;color:#334155;font-size:14px"><strong>Tender:</strong> ${o.title} (${o.ref})</p>
        <p style="margin:0 0 12px;color:#334155;font-size:14px"><strong>Project:</strong> ${o.projectName}</p>
        <p style="margin:0 0 12px;color:#334155;font-size:14px"><strong>Deadline:</strong> ${o.deadline}</p>
        <p style="margin:24px 0 0"><a href="${o.link}" style="display:inline-block;background:#0f172a;color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px;font-size:14px;font-weight:600">Submit your bid</a></p>
      </div>
      <div style="padding:16px 24px;border-top:1px solid #e2e8f0;color:#94a3b8;font-size:12px">This is an automated message from ${BRAND}. Please do not reply.</div>
    </div>
  </body></html>`;
  const text = `Bid deadline tomorrow\n\nDear ${o.name}, bidding closes soon for: ${o.title} (${o.ref}) — ${o.projectName}. Deadline: ${o.deadline}.\nSubmit your bid: ${o.link}\n\n— ${BRAND}`;
  return { html, text };
}

function json(payload: unknown, status: number): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
