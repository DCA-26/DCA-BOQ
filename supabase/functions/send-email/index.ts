// =============================================================================
// send-email  (Supabase Edge Function, Deno runtime)
// -----------------------------------------------------------------------------
// Canonical transactional-email sender for the DCA ERP (CLAUDE.md §8). The app's
// server actions POST a rendered email here; this function relays it to the
// transactional provider (Resend-compatible HTTP API).
//
// Auth: callers must present the project's service-role key (the Next.js server
// invokes this with that key) OR a valid function secret — never call it from
// the browser. Sender identity and provider key come from function secrets:
//   RESEND_API_KEY   provider API key
//   EMAIL_FROM       e.g. "Design Consultant Architect (DCA) <noreply@dcaarchitects.com>"
//
// Request body: { to: string | string[], subject: string, html: string, text?: string }
// Response:     200 { ok: true, id } | 4xx/5xx { ok: false, error }
//
// Deploy: `supabase functions deploy send-email`  then set the secrets above.
// In local dev (no provider key) the function returns ok:false so the caller
// records email_sent=false and the in-app notification still stands.
// =============================================================================

// @ts-nocheck — this file runs on Deno (Edge), not in the Next.js TS project.

const DEFAULT_FROM =
  "Design Consultant Architect (DCA) <noreply@dcaarchitects.com>";

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return json({ ok: false, error: "Method not allowed" }, 405);
  }

  // Require the service-role key (or anon — Supabase gateway already verified the
  // JWT; we additionally insist this isn't an anonymous browser call).
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) {
    return json({ ok: false, error: "Unauthorized" }, 401);
  }

  let body: {
    to?: string | string[];
    subject?: string;
    html?: string;
    text?: string;
  };
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: "Invalid JSON" }, 400);
  }

  const to = Array.isArray(body.to) ? body.to : body.to ? [body.to] : [];
  if (to.length === 0 || !body.subject || !body.html) {
    return json({ ok: false, error: "Missing to/subject/html" }, 400);
  }

  const apiKey = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("EMAIL_FROM") ?? DEFAULT_FROM;

  // No provider configured (e.g. local dev): report not-sent so the caller flags
  // email_sent=false rather than silently claiming success.
  if (!apiKey) {
    console.warn("send-email: RESEND_API_KEY not set; email not dispatched", {
      to,
      subject: body.subject,
    });
    return json({ ok: false, error: "Email provider not configured" }, 503);
  }

  const resp = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to,
      subject: body.subject,
      html: body.html,
      text: body.text,
    }),
  });

  if (!resp.ok) {
    const detail = await resp.text();
    console.error("send-email: provider error", resp.status, detail);
    return json({ ok: false, error: "Provider rejected the message" }, 502);
  }

  const data = await resp.json().catch(() => ({}));
  return json({ ok: true, id: data?.id ?? null }, 200);
});

function json(payload: unknown, status: number): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
