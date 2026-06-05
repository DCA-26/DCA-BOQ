-- =============================================================================
-- 20260605000001_init_extensions_enums.sql
-- Extensions, enums, and generic utilities (updated_at trigger, code counters).
-- =============================================================================

-- ---- Extensions ------------------------------------------------------------
create extension if not exists pgcrypto;      -- gen_random_uuid(), crypt()
create extension if not exists "uuid-ossp";

-- ---- Enums -----------------------------------------------------------------
create type user_role         as enum ('admin','sr_architect','jr_architect','client','contractor');
create type project_status    as enum ('active','on_hold','completed','archived');
create type boq_status        as enum ('draft','internal_review','client_dispatched','revision_required','finalized');
create type section_type      as enum ('Civil','Electrical','Plumbing','Interior','HVAC','Fire Safety','Finishing','Landscaping','Other');
create type tender_status     as enum ('draft','published','under_evaluation','awarded','cancelled');
create type invitation_status as enum ('invited','viewed','bid_submitted','declined');
create type bid_status        as enum ('draft','submitted','withdrawn');
create type amendment_status  as enum ('pending','accepted','declined');

-- ---- Generic updated_at trigger -------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---- Auto-incrementing scoped codes (PROJ-YYYY-NNN etc.) -------------------
-- One atomic counter per scope string. Upsert guarantees no race / no gaps
-- within a transaction-safe increment.
create table public.app_counters (
  scope       text primary key,
  last_value  integer not null default 0
);
-- Counters are infrastructure, not user data: lock the table down entirely.
alter table public.app_counters enable row level security;
-- (No policies => no access for `authenticated`. Only SECURITY DEFINER fns touch it.)

create or replace function public.next_seq(p_scope text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_value integer;
begin
  insert into public.app_counters (scope, last_value)
  values (p_scope, 1)
  on conflict (scope)
  do update set last_value = public.app_counters.last_value + 1
  returning last_value into v_value;
  return v_value;
end;
$$;

comment on function public.next_seq(text) is
  'Atomically returns the next integer for a counter scope (e.g. "PROJ-2026").';
