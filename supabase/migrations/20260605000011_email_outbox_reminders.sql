-- =============================================================================
-- 20260605000011_email_outbox_reminders.sql  (Step 16)
-- Durable email outbox (retry channel) + 24h bid-reminder dedupe column.
--
-- Why an outbox: §8 requires failed sends to retry 3× (15 min apart) and alert
-- Admin on final failure. The app sends transactional email inline (best-effort);
-- when that fails it ENQUEUES the rendered message here, and a scheduled Edge
-- Function (process-email-outbox) drains the queue with backoff. The outbox is
-- the source of truth for delivery of retried mail.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- email_outbox
-- ---------------------------------------------------------------------------
create table public.email_outbox (
  id              uuid primary key default gen_random_uuid(),
  to_addresses    text[] not null,                 -- one or more recipients
  subject         text not null,
  html            text not null,
  text            text,
  status          text not null default 'pending'
                    check (status in ('pending','sent','failed')),
  attempts        integer not null default 0,
  max_attempts    integer not null default 3,
  next_attempt_at timestamptz not null default now(),
  last_error      text,
  created_at      timestamptz not null default now(),
  sent_at         timestamptz
);
-- The cron worker polls due, still-pending rows.
create index email_outbox_due_idx
  on public.email_outbox (next_attempt_at)
  where status = 'pending';

-- RLS on, NO policies: the table is service-role only (the inline enqueue uses
-- the service-role client, which bypasses RLS; the cron worker likewise). No
-- authenticated user may ever read or write the queue.
alter table public.email_outbox enable row level security;

-- ---------------------------------------------------------------------------
-- tender_invitations.reminder_sent_at — dedupe the 24h deadline reminder (#6)
-- so the cron emails each non-bidder at most once.
-- ---------------------------------------------------------------------------
alter table public.tender_invitations
  add column if not exists reminder_sent_at timestamptz;

-- =============================================================================
-- SCHEDULING (manual, environment-specific — NOT auto-applied)
-- -----------------------------------------------------------------------------
-- The two Edge Functions are scheduled with pg_cron + pg_net once the project
-- has those extensions enabled and the service-role key stored in Vault. Run the
-- block below by hand in the SQL editor (left commented so this migration never
-- fails where the extensions/secret are absent). Replace <PROJECT_REF> /
-- <SERVICE_ROLE_KEY> or read them from Vault.
--
--   create extension if not exists pg_cron;
--   create extension if not exists pg_net;
--
--   -- Drain the email outbox every 5 minutes.
--   select cron.schedule('process-email-outbox', '*/5 * * * *', $$
--     select net.http_post(
--       url     := 'https://<PROJECT_REF>.functions.supabase.co/process-email-outbox',
--       headers := jsonb_build_object(
--                    'Authorization', 'Bearer <SERVICE_ROLE_KEY>',
--                    'Content-Type', 'application/json'),
--       body    := '{}'::jsonb
--     );
--   $$);
--
--   -- Send 24h bid-deadline reminders hourly.
--   select cron.schedule('tender-reminders', '0 * * * *', $$
--     select net.http_post(
--       url     := 'https://<PROJECT_REF>.functions.supabase.co/tender-reminders',
--       headers := jsonb_build_object(
--                    'Authorization', 'Bearer <SERVICE_ROLE_KEY>',
--                    'Content-Type', 'application/json'),
--       body    := '{}'::jsonb
--     );
--   $$);
-- =============================================================================
