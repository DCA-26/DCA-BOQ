-- =============================================================================
-- 20260605000002_identity_projects.sql
-- profiles, projects, project_team + role/access helper functions + RLS.
-- =============================================================================

-- ===========================================================================
-- profiles
-- ===========================================================================
create table public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  full_name     text not null,
  email         text not null unique,
  role          user_role not null,
  company_name  text,
  phone         text,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index profiles_role_idx  on public.profiles (role);
create index profiles_email_idx on public.profiles (email);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Access helper functions (SECURITY DEFINER => bypass RLS, no recursion).
-- These are the single source of truth for "who am I / what can I see".
-- ---------------------------------------------------------------------------
create or replace function public.my_role()
returns user_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.my_email()
returns text
language sql stable security definer set search_path = public as $$
  select email from public.profiles where id = auth.uid()
$$;

create or replace function public.is_active_user()
returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_active from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public as $$
  select public.my_role() = 'admin'
$$;

-- admin + sr_architect (the "manager" tier)
create or replace function public.is_sr_or_admin()
returns boolean
language sql stable security definer set search_path = public as $$
  select public.my_role() in ('admin','sr_architect')
$$;

-- admin + sr_architect + jr_architect (internal staff, always see rates)
create or replace function public.is_internal()
returns boolean
language sql stable security definer set search_path = public as $$
  select public.my_role() in ('admin','sr_architect','jr_architect')
$$;

grant execute on function
    public.my_role(), public.my_email(), public.is_active_user(),
    public.is_admin(), public.is_sr_or_admin(), public.is_internal()
  to authenticated;

-- ---- profiles RLS ----------------------------------------------------------
alter table public.profiles enable row level security;

-- Everyone authenticated may read their own profile.
create policy profiles_select_self on public.profiles
  for select to authenticated
  using (id = auth.uid());

-- Internal staff may read all profiles (needed to assign teams, invite
-- contractors, render author/reviewer names). Clients/contractors: self only.
create policy profiles_select_internal on public.profiles
  for select to authenticated
  using (public.is_internal());

-- ONLY Admin creates/edits accounts (system-level user management).
create policy profiles_admin_insert on public.profiles
  for insert to authenticated
  with check (public.is_admin());

create policy profiles_admin_update on public.profiles
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Users may update their own non-privileged fields (name/phone/company).
-- Role/is_active changes are still admin-only; enforced again in server actions.
create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid() and role = public.my_role());

-- No delete policy: accounts are deactivated (is_active=false), never deleted.

-- ===========================================================================
-- projects
-- ===========================================================================
create table public.projects (
  id               uuid primary key default gen_random_uuid(),
  project_code     text unique,                          -- PROJ-YYYY-NNN (auto)
  name             text not null,
  description      text,
  location         text,
  type             text,
  status           project_status not null default 'active',
  sr_architect_id  uuid not null references public.profiles(id),
  client_email     text,
  client_name      text,
  budget_estimate  numeric(14,2) check (budget_estimate is null or budget_estimate >= 0),
  start_date       date,
  end_date         date,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date)
);

create index projects_sr_idx           on public.projects (sr_architect_id);
create index projects_client_email_idx on public.projects (lower(client_email));

create trigger projects_set_updated_at
  before update on public.projects
  for each row execute function public.set_updated_at();

-- Auto project_code: PROJ-YYYY-NNN
create or replace function public.gen_project_code()
returns trigger language plpgsql security definer set search_path = public as $$
declare yr text := to_char(coalesce(new.start_date, current_date), 'YYYY');
begin
  if new.project_code is null then
    new.project_code := 'PROJ-' || yr || '-' ||
                        lpad(public.next_seq('PROJ-' || yr)::text, 3, '0');
  end if;
  return new;
end;
$$;

create trigger projects_gen_code
  before insert on public.projects
  for each row execute function public.gen_project_code();

-- ===========================================================================
-- project_team  (Sr. Architect assigns EXISTING Jr. Architects)
-- ===========================================================================
create table public.project_team (
  id               uuid primary key default gen_random_uuid(),
  project_id       uuid not null references public.projects(id) on delete cascade,
  user_id          uuid not null references public.profiles(id) on delete cascade,
  role_in_project  text,
  assigned_by      uuid references public.profiles(id),
  created_at       timestamptz not null default now(),
  unique (project_id, user_id)
);

create index project_team_user_idx    on public.project_team (user_id);
create index project_team_project_idx on public.project_team (project_id);

-- ---------------------------------------------------------------------------
-- has_project_access(project) — admin | owning Sr | assigned Jr.
-- (Client/contractor access is scoped at BOQ/tender level, not project.)
-- ---------------------------------------------------------------------------
create or replace function public.has_project_access(p_project uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.projects pr
    where pr.id = p_project
      and (
        public.is_admin()
        or pr.sr_architect_id = auth.uid()
        or exists (
          select 1 from public.project_team t
          where t.project_id = pr.id and t.user_id = auth.uid()
        )
      )
  )
$$;

-- owning Sr (or admin) of a project — for team management / dispatch rights
create or replace function public.owns_project(p_project uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.projects pr
    where pr.id = p_project
      and (public.is_admin() or pr.sr_architect_id = auth.uid())
  )
$$;

grant execute on function public.has_project_access(uuid), public.owns_project(uuid) to authenticated;

-- ---- projects RLS ----------------------------------------------------------
alter table public.projects enable row level security;

-- NOTE: this references the row's OWN columns directly instead of calling
-- has_project_access(id) (which self-queries public.projects). When an INSERT/
-- UPDATE carries a RETURNING clause, Postgres re-applies this SELECT policy to
-- the new row; a self-query can't see the not-yet-visible row and would falsely
-- reject the statement with 42501. Direct column refs evaluate correctly.
create policy projects_select on public.projects
  for select to authenticated
  using (
    public.is_admin()
    or sr_architect_id = auth.uid()
    or exists (
      select 1 from public.project_team t
      where t.project_id = projects.id and t.user_id = auth.uid()
    )
    or (client_email is not null and lower(client_email) = lower(public.my_email()))
  );

-- Only Sr/Admin create projects; Sr is set as owner.
create policy projects_insert on public.projects
  for insert to authenticated
  with check (
    public.is_sr_or_admin()
    and (public.is_admin() or sr_architect_id = auth.uid())
  );

create policy projects_update on public.projects
  for update to authenticated
  using (public.owns_project(id))
  with check (public.owns_project(id));

create policy projects_delete on public.projects
  for delete to authenticated
  using (public.is_admin());

-- ---- project_team RLS ------------------------------------------------------
alter table public.project_team enable row level security;

-- Visible to anyone with project access, plus the assigned user themselves.
create policy project_team_select on public.project_team
  for select to authenticated
  using (public.has_project_access(project_id) or user_id = auth.uid());

-- Only the owning Sr (or admin) manages the team.
create policy project_team_insert on public.project_team
  for insert to authenticated
  with check (public.owns_project(project_id));

create policy project_team_delete on public.project_team
  for delete to authenticated
  using (public.owns_project(project_id));

create policy project_team_update on public.project_team
  for update to authenticated
  using (public.owns_project(project_id))
  with check (public.owns_project(project_id));
