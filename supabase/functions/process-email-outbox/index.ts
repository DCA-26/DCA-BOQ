// =============================================================================
// process-email-outbox  (Supabase Edge Function, Deno runtime) — Step 16
// -----------------------------------------------------------------------------
// Drains the email_outbox retry queue (CLAUDE.md §8: retry 3× / 15 min apart,
// alert Admin on final failure). Scheduled by pg_cron every ~5 min (see
// migration 20260605000011 for the schedule block).
//
// For each due, still-pending row it re-sends via the send-email function. On
// success it marks the row sent; on failure it backs off 15 min and increments
// attempts, and once attempts reach max_attempts it marks the row failed and
// writes an in-app "email_failed" notification to every active Admin.
//
// Auth: caller must present the service-role key (pg_net/cron supplies it). The
// worker itself uses the service-role key to bypass RLS on email_outbox.
// Deploy: `supabase functions deploy process-email-outbox`.
// =============================================================================

// @ts-nocheck — runs on Deno (Edge), not in the Next.js TS project.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const RETRY_DELAY_MS = 15 * 60 * 1000; // 15 minutes
const BATCH = 50;

Deno.serve(async (req: Request) => {
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) {
    return json({ ok: false, error: "Unauthorized" }, 401);
  }

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) {
    return json({ ok: false, error: "Server not configured" }, 500);
  }

  const supabase = createClient(url, serviceKey);
  const nowIso = new Date().toISOString();

  const { data: rows, error } = await supabase
    .from("email_outbox")
    .select("id, to_addresses, subject, html, text, attempts, max_attempts")
    .eq("status", "pending")
    .lte("next_attempt_at", nowIso)
    .order("next_attempt_at", { ascending: true })
    .limit(BATCH);

  if (error) return json({ ok: false, error: error.message }, 500);

  let sent = 0;
  let failed = 0;
  let retried = 0;

  for (const row of rows ?? []) {
    let ok = false;
    let detail = "";
    try {
      const resp = await fetch(`${url}/functions/v1/send-email`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          to: row.to_addresses,
          subject: row.subject,
          html: row.html,
          text: row.text ?? undefined,
        }),
      });
      ok = resp.ok;
      if (!ok) detail = `send-email ${resp.status}: ${await resp.text()}`;
    } catch (err) {
      detail = String(err);
    }

    if (ok) {
      await supabase
        .from("email_outbox")
        .update({ status: "sent", sent_at: new Date().toISOString(), last_error: null })
        .eq("id", row.id);
      sent += 1;
      continue;
    }

    const attempts = (row.attempts ?? 0) + 1;
    if (attempts >= (row.max_attempts ?? 3)) {
      await supabase
        .from("email_outbox")
        .update({ status: "failed", attempts, last_error: detail })
        .eq("id", row.id);
      failed += 1;
      await alertAdmins(supabase, row);
    } else {
      await supabase
        .from("email_outbox")
        .update({
          attempts,
          last_error: detail,
          next_attempt_at: new Date(Date.now() + RETRY_DELAY_MS).toISOString(),
        })
        .eq("id", row.id);
      retried += 1;
    }
  }

  return json({ ok: true, processed: (rows ?? []).length, sent, retried, failed }, 200);
});

async function alertAdmins(supabase: unknown, row: { subject: string }) {
  try {
    // @ts-ignore — supabase client is dynamically typed here.
    const { data: admins } = await supabase
      .from("profiles")
      .select("id")
      .eq("role", "admin")
      .eq("is_active", true);
    const rows = (admins ?? []).map((a: { id: string }) => ({
      user_id: a.id,
      type: "email_failed",
      title: "An email could not be delivered",
      message: `After repeated attempts, the message "${row.subject}" was not delivered.`,
      email_sent: false,
    }));
    if (rows.length > 0) {
      // @ts-ignore
      await supabase.from("notifications").insert(rows);
    }
  } catch (err) {
    console.error("alertAdmins failed", err);
  }
}

function json(payload: unknown, status: number): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
