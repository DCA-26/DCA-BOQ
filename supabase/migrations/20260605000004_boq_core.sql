-- =============================================================================
-- 20260605000004_boq_core.sql
-- boqs, boq_sections, boq_items + generated columns + calc/total triggers + RLS.
-- =============================================================================

-- ===========================================================================
-- boqs
-- ===========================================================================
create table public.boqs (
  id                   uuid primary key default gen_random_uuid(),
  project_id           uuid not null references public.projects(id) on delete cascade,
  boq_number           text unique,                       -- BOQ-YYYY-NNN (auto)
  title                text not null,
  description          text,
  status               boq_status not null default 'draft',
  created_by           uuid not null references public.profiles(id),
  reviewed_by          uuid references public.profiles(id),
  client_email         text,
  client_name          text,
  dispatch_date        timestamptz,
  client_revision_note text,
  revision_count       integer not null default 0,
  -- maintained by trigger from items (DB is source of truth):
  subtotal             numeric(14,2) not null default 0,
  total_gst            numeric(14,2) not null default 0,
  grand_total          numeric(14,2) not null default 0,
  terms_conditions     text,
  validity_days        integer,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create index boqs_project_idx on public.boqs (project_id);
create index boqs_status_idx  on public.boqs (status);
create index boqs_client_idx  on public.boqs (lower(client_email));

create trigger boqs_set_updated_at
  before update on public.boqs
  for each row execute function public.set_updated_at();

-- Auto boq_number: BOQ-YYYY-NNN
create or replace function public.gen_boq_number()
returns trigger language plpgsql security definer set search_path = public as $$
declare yr text := to_char(current_date, 'YYYY');
begin
  if new.boq_number is null then
    new.boq_number := 'BOQ-' || yr || '-' ||
                      lpad(public.next_seq('BOQ-' || yr)::text, 3, '0');
  end if;
  return new;
end;
$$;

create trigger boqs_gen_number
  before insert on public.boqs
  for each row execute function public.gen_boq_number();

-- ===========================================================================
-- boq_sections
-- ===========================================================================
create table public.boq_sections (
  id             uuid primary key default gen_random_uuid(),
  boq_id         uuid not null references public.boqs(id) on delete cascade,
  section_type   section_type not null,
  section_name   text not null,
  display_order  integer not null default 0,
  section_total  numeric(14,2) not null default 0,        -- maintained by trigger
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index boq_sections_boq_idx on public.boq_sections (boq_id);

create trigger boq_sections_set_updated_at
  before update on public.boq_sections
  for each row execute function public.set_updated_at();

-- ===========================================================================
-- boq_items  (generated columns are the source of truth for money)
-- ===========================================================================
-- Calculation path is chosen by presence of length & width (Interior-type
-- sections carry them => area formula; everything else => quantity × rate).
-- NOTE: a Postgres generated column may reference only same-row columns, so the
-- base expression is inlined in each of the three columns (it cannot read a
-- sibling generated column).
create table public.boq_items (
  id                   uuid primary key default gen_random_uuid(),
  boq_id               uuid not null references public.boqs(id) on delete cascade,
  section_id           uuid not null references public.boq_sections(id) on delete cascade,
  library_item_id      uuid references public.material_library(id),  -- nullable; independent after import
  item_code            text,
  item_name            text not null,
  unit                 text not null,
  quantity             numeric(14,3) not null default 0 check (quantity >= 0),
  architect_rate       numeric(14,2) not null default 0 check (architect_rate >= 0),
  gst_percent          numeric(5,2)  not null default 18 check (gst_percent in (0,5,9,12,18,28)),
  length               numeric(14,3) check (length is null or length > 0),
  width                numeric(14,3) check (width  is null or width  > 0),
  short_description    text,
  detailed_description text,
  display_order        integer not null default 0,
  remarks              text,

  amount numeric(14,2) generated always as (
    round(
      case when length is not null and width is not null
           then length * width * architect_rate
           else quantity * architect_rate
      end, 2)
  ) stored,

  gst_amount numeric(14,2) generated always as (
    round(
      (case when length is not null and width is not null
            then length * width * architect_rate
            else quantity * architect_rate
       end) * gst_percent / 100.0, 2)
  ) stored,

  total_with_gst numeric(14,2) generated always as (
    round(
      case when length is not null and width is not null
           then length * width * architect_rate
           else quantity * architect_rate
      end, 2)
    +
    round(
      (case when length is not null and width is not null
            then length * width * architect_rate
            else quantity * architect_rate
       end) * gst_percent / 100.0, 2)
  ) stored,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index boq_items_boq_idx     on public.boq_items (boq_id);
create index boq_items_section_idx on public.boq_items (section_id);

create trigger boq_items_set_updated_at
  before update on public.boq_items
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Totals roll-up: section_total = SUM(total_with_gst) per section;
-- boq.subtotal/total_gst/grand_total = SUM over the boq.
-- Runs after any item insert/update/delete; recomputes the affected section(s)
-- and the boq from scratch (correct under any edit, incl. section moves).
-- ---------------------------------------------------------------------------
create or replace function public.recalc_boq_totals()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_boq uuid := coalesce(new.boq_id, old.boq_id);
begin
  -- Recompute every section of the affected boq.
  update public.boq_sections s
  set section_total = coalesce((
        select sum(i.total_with_gst) from public.boq_items i where i.section_id = s.id
      ), 0)
  where s.boq_id = v_boq;

  -- Recompute the boq headline totals.
  update public.boqs b
  set subtotal    = coalesce((select sum(i.amount)         from public.boq_items i where i.boq_id = b.id), 0),
      total_gst   = coalesce((select sum(i.gst_amount)     from public.boq_items i where i.boq_id = b.id), 0),
      grand_total = coalesce((select sum(i.total_with_gst) from public.boq_items i where i.boq_id = b.id), 0)
  where b.id = v_boq;

  return null;  -- AFTER trigger
end;
$$;

create trigger boq_items_recalc_totals
  after insert or update or delete on public.boq_items
  for each row execute function public.recalc_boq_totals();

-- ---------------------------------------------------------------------------
-- BOQ access helpers (need boqs to exist first).
-- ---------------------------------------------------------------------------
-- Read access: internal staff with project access, OR the matched client when
-- the BOQ has been dispatched/finalized.
create or replace function public.has_boq_access(p_boq uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.boqs b
    where b.id = p_boq
      and (
        public.has_project_access(b.project_id)
        or (
          b.client_email is not null
          and lower(b.client_email) = lower(public.my_email())
          and b.status in ('client_dispatched','finalized','revision_required')
        )
      )
  )
$$;

-- Edit access: internal staff with project access (state-specific rules — e.g.
-- "Jr only in draft" — are enforced in server actions per the state machine).
create or replace function public.can_edit_boq(p_boq uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_internal() and exists (
    select 1 from public.boqs b
    where b.id = p_boq and public.has_project_access(b.project_id)
  )
$$;

grant execute on function public.has_boq_access(uuid), public.can_edit_boq(uuid) to authenticated;

-- ---- boqs RLS --------------------------------------------------------------
alter table public.boqs enable row level security;

create policy boqs_select on public.boqs
  for select to authenticated
  using (has_boq_access(id));

create policy boqs_insert on public.boqs
  for insert to authenticated
  with check (
    public.is_internal()
    and public.has_project_access(project_id)
    and created_by = auth.uid()
    and status = 'draft'
  );

-- Internal edits (drafting, review, dispatch). Transition legality is checked
-- server-side; RLS guarantees only project-scoped staff can touch the row.
create policy boqs_update_internal on public.boqs
  for update to authenticated
  using (can_edit_boq(id))
  with check (can_edit_boq(id));

-- Client may act on their own dispatched BOQ (approve -> finalized, or request
-- revision). Server action validates the exact transition.
create policy boqs_update_client on public.boqs
  for update to authenticated
  using (
    public.my_role() = 'client'
    and client_email is not null
    and lower(client_email) = lower(public.my_email())
    and status in ('client_dispatched','revision_required')
  )
  with check (
    public.my_role() = 'client'
    and client_email is not null
    and lower(client_email) = lower(public.my_email())
  );

create policy boqs_delete on public.boqs
  for delete to authenticated
  using (public.owns_project(project_id) and status = 'draft');

-- ---- boq_sections RLS ------------------------------------------------------
alter table public.boq_sections enable row level security;

create policy boq_sections_select on public.boq_sections
  for select to authenticated
  using (has_boq_access(boq_id));

create policy boq_sections_write on public.boq_sections
  for all to authenticated
  using (can_edit_boq(boq_id))
  with check (can_edit_boq(boq_id));

-- ---- boq_items RLS ---------------------------------------------------------
-- NOTE: contractors get NO policy here, so RLS default-denies all direct access
-- to the base table. They read item data ONLY through boq_items_visible, which
-- exposes name/unit/qty and masks every financial column. (migration ...010)
alter table public.boq_items enable row level security;

create policy boq_items_select on public.boq_items
  for select to authenticated
  using (has_boq_access(boq_id));

create policy boq_items_write on public.boq_items
  for all to authenticated
  using (can_edit_boq(boq_id))
  with check (can_edit_boq(boq_id));
