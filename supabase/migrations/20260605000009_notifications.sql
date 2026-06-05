-- =============================================================================
-- 20260605000009_notifications.sql
-- notifications (in-app + email tracking) + RLS.
-- =============================================================================

create table public.notifications (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles(id) on delete cascade,
  type           text not null,
  title          text not null,
  message        text,
  reference_id   uuid,
  reference_type text,
  is_read        boolean not null default false,
  email_sent     boolean not null default false,
  created_at     timestamptz not null default now()
);
create index notifications_user_idx        on public.notifications (user_id);
create index notifications_user_unread_idx on public.notifications (user_id) where is_read = false;

-- ---- RLS -------------------------------------------------------------------
alter table public.notifications enable row level security;

-- A user reads only their own notifications.
create policy notifications_select on public.notifications
  for select to authenticated
  using (user_id = auth.uid());

-- A user may update only their own (mark read). Creation is done server-side
-- (SECURITY DEFINER / service role) when events fire — no client insert policy.
create policy notifications_update on public.notifications
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
