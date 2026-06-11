-- =============================================================================
-- 20260605000016_audit_tables.sql
-- Change 2 (v2): four audit/settings tables that the v1 build omitted —
--   organization_settings, approval_history, activity_log,
--   client_revision_requests (CLAUDE.md §6) — with RLS.
--
-- Reads/UI land later: organization_settings powers the setup wizard + Settings
-- page (Change 7); approval_history + activity_log power the approval-panel
-- timeline + Activity page (Change 8). This migration only creates the tables,
-- their RLS, and grants; the server actions are wired to WRITE them in this
-- same change.
-- =============================================================================

-- ===========================================================================
-- organization_settings — single org record (org name, currency, contact).
-- Bootstrapped by the first-run setup wizard via the service-role client
-- (Change 7), so the INSERT policy can stay admin-only without a chicken/egg.
-- ===========================================================================
create table public.organization_settings (
  id               uuid primary key default gen_random_uuid(),
  org_name         text not null,
  org_logo_url     text,
  default_currency text not null default 'INR',
  address          text,
  phone            text,
  email            text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create trigger organization_settings_set_updated_at
  before update on public.organization_settings
  for each row execute function public.set_updated_at();

alter table public.organization_settings enable row level security;

-- Everyone authenticated may read it (org name/currency are app-wide chrome,
-- shown to clients & contractors too).
create policy organization_settings_select on public.organization_settings
  for select to authenticated
  using (true);

-- Only Admin edits org settings (Settings page is admin-only, §11).
create policy organization_settings_insert on public.organization_settings
  for insert to authenticated
  with check (public.is_admin());

create policy organization_settings_update on public.organization_settings
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ===========================================================================
-- approval_history — one row per BOQ status transition (the workflow timeline).
-- Visible to anyone who can see the BOQ (internal staff + the matched client);
-- contractors never see BOQs, so has_boq_access already excludes them.
-- ===========================================================================
create table public.approval_history (
  id                uuid primary key default gen_random_uuid(),
  boq_id            uuid not null references public.boqs(id) on delete cascade,
  action            text not null,            -- created/submitted/sr_approved/
                                              -- sr_rejected/dispatched/
                                              -- client_approved/client_revision/
                                              -- resubmitted
  performed_by      uuid references public.profiles(id),
  performed_by_name text,
  notes             text,
  version_number    integer,
  from_status       text,
  to_status         text,
  created_at        timestamptz not null default now()
);

create index approval_history_boq_idx on public.approval_history (boq_id, created_at);

alter table public.approval_history enable row level security;

create policy approval_history_select on public.approval_history
  for select to authenticated
  using (public.has_boq_access(boq_id));

-- The actor records their own transition; they must already have BOQ access
-- (the server action verified the role + source status before calling).
create policy approval_history_insert on public.approval_history
  for insert to authenticated
  with check (performed_by = auth.uid() and public.has_boq_access(boq_id));

-- ===========================================================================
-- activity_log — org-wide audit feed (Activity page, Admin only, §11).
-- ===========================================================================
create table public.activity_log (
  id                uuid primary key default gen_random_uuid(),
  action            text not null,            -- project_created, team_member_added,
                                              -- team_member_removed, user_created, …
  entity_type       text,
  entity_id         uuid,
  performed_by      uuid references public.profiles(id),
  performed_by_name text,
  details           text,
  project_id        uuid references public.projects(id) on delete set null,
  created_at        timestamptz not null default now()
);

create index activity_log_created_idx on public.activity_log (created_at desc);

alter table public.activity_log enable row level security;

-- Only Admin reads the global feed.
create policy activity_log_select on public.activity_log
  for select to authenticated
  using (public.is_admin());

-- Any authenticated actor logs their own activity (stamp = self).
create policy activity_log_insert on public.activity_log
  for insert to authenticated
  with check (performed_by = auth.uid());

-- ===========================================================================
-- client_revision_requests — a durable record each time a client asks for
-- changes (distinct from the per-item boq_item_remarks). Resolved when the
-- author resubmits.
-- ===========================================================================
create table public.client_revision_requests (
  id                uuid primary key default gen_random_uuid(),
  boq_id            uuid not null references public.boqs(id) on delete cascade,
  requested_by      uuid references public.profiles(id),
  requested_by_name text,
  revision_notes    text,
  status            text not null default 'pending'
                    check (status in ('pending', 'resolved')),
  version_number    integer,
  created_at        timestamptz not null default now()
);

create index client_revision_requests_boq_idx
  on public.client_revision_requests (boq_id, created_at);

alter table public.client_revision_requests enable row level security;

create policy client_revision_requests_select on public.client_revision_requests
  for select to authenticated
  using (public.has_boq_access(boq_id));

-- The requesting client stamps themselves; needs BOQ access (matched client).
create policy client_revision_requests_insert on public.client_revision_requests
  for insert to authenticated
  with check (requested_by = auth.uid() and public.has_boq_access(boq_id));

-- Internal staff (with project/BOQ access) flip pending → resolved on resubmit.
create policy client_revision_requests_update on public.client_revision_requests
  for update to authenticated
  using (public.has_boq_access(boq_id))
  with check (public.has_boq_access(boq_id));

-- ===========================================================================
-- Grants (explicit, matching migration 12's posture; RLS still gates rows).
-- ===========================================================================
grant select, insert, update, delete
  on public.organization_settings,
     public.approval_history,
     public.activity_log,
     public.client_revision_requests
  to authenticated;
