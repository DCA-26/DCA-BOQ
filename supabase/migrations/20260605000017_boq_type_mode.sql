-- =============================================================================
-- Change 3 — BOQ classification: boq_type (9, required) + boq_mode (3, default
-- detailed) on boqs (CLAUDE.md §6, §7, §11 "Create BOQ dialog").
--   boq_type : civil/electrical/plumbing/interior/hvac/fire_safety/finishing/
--              landscaping/other  — required (NOT NULL, no default; the creator
--              always chooses it).
--   boq_mode : detailed/lump_sum/schedule_of_rates — NOT NULL default 'detailed'.
-- Pure additive change; no RLS impact (boqs policies already cover the table).
-- =============================================================================

create type public.boq_type as enum (
  'civil',
  'electrical',
  'plumbing',
  'interior',
  'hvac',
  'fire_safety',
  'finishing',
  'landscaping',
  'other'
);

create type public.boq_mode as enum (
  'detailed',
  'lump_sum',
  'schedule_of_rates'
);

-- boq_mode: safe to add NOT NULL in one step — existing rows take the default.
alter table public.boqs
  add column boq_mode public.boq_mode not null default 'detailed';

-- boq_type: add nullable, backfill existing rows from their title, then enforce
-- NOT NULL. No default afterwards — new rows must supply a type explicitly.
alter table public.boqs
  add column boq_type public.boq_type;

update public.boqs
set boq_type = case
  when title ilike '%electric%'   then 'electrical'::public.boq_type
  when title ilike '%plumb%'      then 'plumbing'::public.boq_type
  when title ilike '%interior%'   then 'interior'::public.boq_type
  when title ilike '%hvac%'       then 'hvac'::public.boq_type
  when title ilike '%fire%'       then 'fire_safety'::public.boq_type
  when title ilike '%finish%'     then 'finishing'::public.boq_type
  when title ilike '%landscap%'   then 'landscaping'::public.boq_type
  else 'civil'::public.boq_type
end
where boq_type is null;

alter table public.boqs
  alter column boq_type set not null;
