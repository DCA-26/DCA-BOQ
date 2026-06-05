-- =============================================================================
-- 20260605000003_material_library.sql
-- Material library (reference catalogue) + RLS. Soft-delete on reference.
-- =============================================================================

create table public.material_library (
  id             uuid primary key default gen_random_uuid(),
  item_code      text unique,                            -- LIB-CAT-NNN (auto)
  item_name      text not null,
  category       text not null
                 check (category in ('Civil','Electrical','Plumbing','Interior',
                                     'HVAC','Fire Safety','Finishing','Landscaping')),
  sub_category   text,
  unit           text not null,
  standard_rate  numeric(14,2) not null check (standard_rate >= 0),
  gst_percent    numeric(5,2)  not null default 18
                 check (gst_percent in (0,5,9,12,18,28)),
  description    text,
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index material_library_category_idx on public.material_library (category);
create index material_library_active_idx    on public.material_library (is_active);

create trigger material_library_set_updated_at
  before update on public.material_library
  for each row execute function public.set_updated_at();

-- Auto item_code: LIB-<CATEGORY>-NNN  (e.g. LIB-CIVIL-001)
create or replace function public.gen_library_code()
returns trigger language plpgsql security definer set search_path = public as $$
declare cat text := upper(replace(new.category, ' ', ''));
begin
  if new.item_code is null then
    new.item_code := 'LIB-' || cat || '-' ||
                     lpad(public.next_seq('LIB-' || cat)::text, 3, '0');
  end if;
  return new;
end;
$$;

create trigger material_library_gen_code
  before insert on public.material_library
  for each row execute function public.gen_library_code();

-- ---- RLS -------------------------------------------------------------------
alter table public.material_library enable row level security;

-- All internal staff may view the library (Jr = view only). Clients/contractors: no.
create policy material_library_select on public.material_library
  for select to authenticated
  using (public.is_internal());

-- Only Admin/Sr add & edit. (Soft-delete = UPDATE is_active=false, also Sr/Admin.)
create policy material_library_insert on public.material_library
  for insert to authenticated
  with check (public.is_sr_or_admin());

create policy material_library_update on public.material_library
  for update to authenticated
  using (public.is_sr_or_admin())
  with check (public.is_sr_or_admin());

-- No delete policy: referenced items are soft-deleted (is_active=false), never removed.
