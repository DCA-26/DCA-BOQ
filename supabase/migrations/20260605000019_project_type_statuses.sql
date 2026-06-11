-- =============================================================================
-- Change 6 (v2 alignment): project_type enum + full project_status set.
--
-- CLAUDE.md §7 final enums:
--   Project types (6):    residential, commercial, industrial, institutional,
--                         mixed_use, other
--   Project statuses (6): draft, active, on_hold, completed, cancelled, archived
--
-- The original build shipped project_status with 4 values (active/on_hold/
-- completed/archived) and stored projects.type as free text. This brings both
-- in line with the canonical schema. Idempotent so `db reset` + re-run is safe.
-- =============================================================================

-- 1. project_status: add the two missing lifecycle states.
--    'draft'     -> a project that exists before it is activated.
--    'cancelled' -> a project killed before completion (distinct from archived).
do $$
begin
  if not exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
                 where t.typname = 'project_status' and e.enumlabel = 'draft') then
    alter type project_status add value 'draft' before 'active';
  end if;
  if not exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
                 where t.typname = 'project_status' and e.enumlabel = 'cancelled') then
    alter type project_status add value 'cancelled' before 'archived';
  end if;
end $$;

-- 2. project_type: the fixed 6-value enum.
do $$
begin
  if not exists (select 1 from pg_type where typname = 'project_type') then
    create type project_type as enum (
      'residential','commercial','industrial','institutional','mixed_use','other'
    );
  end if;
end $$;

-- 3. Convert projects.type (text -> project_type). Existing free text is
--    lower-cased and matched; anything blank/unmappable becomes NULL so the
--    conversion never fails on stray legacy data. Column stays nullable.
alter table public.projects
  alter column type drop default;

alter table public.projects
  alter column type type project_type
  using (
    case lower(btrim(coalesce(type, '')))
      when ''             then null
      when 'residential'  then 'residential'::project_type
      when 'commercial'   then 'commercial'::project_type
      when 'industrial'   then 'industrial'::project_type
      when 'institutional' then 'institutional'::project_type
      when 'mixed_use'    then 'mixed_use'::project_type
      when 'mixed-use'    then 'mixed_use'::project_type
      when 'other'        then 'other'::project_type
      else null
    end
  );
