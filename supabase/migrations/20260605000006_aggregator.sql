-- =============================================================================
-- 20260605000006_aggregator.sql
-- boq_aggregations, boq_aggregation_items + RLS.
-- =============================================================================

create table public.boq_aggregations (
  id               uuid primary key default gen_random_uuid(),
  project_id       uuid not null references public.projects(id) on delete cascade,
  aggregation_name text not null,
  created_by       uuid references public.profiles(id),
  created_at       timestamptz not null default now()
);
create index boq_aggregations_project_idx on public.boq_aggregations (project_id);

create table public.boq_aggregation_items (
  id             uuid primary key default gen_random_uuid(),
  aggregation_id uuid not null references public.boq_aggregations(id) on delete cascade,
  -- BOQ may be deleted later; keep the aggregation row but null the link so the
  -- aggregator can render the "BOQ no longer available" placeholder gracefully.
  boq_id         uuid references public.boqs(id) on delete set null,
  included       boolean not null default true,
  created_at     timestamptz not null default now()
);
create index boq_aggregation_items_agg_idx on public.boq_aggregation_items (aggregation_id);

-- ---- RLS -------------------------------------------------------------------
-- Aggregator is an internal tool (Admin/Sr/Jr), scoped to projects they access.
alter table public.boq_aggregations enable row level security;
create policy boq_aggregations_select on public.boq_aggregations
  for select to authenticated
  using (public.is_internal() and public.has_project_access(project_id));
create policy boq_aggregations_insert on public.boq_aggregations
  for insert to authenticated
  with check (public.is_internal() and public.has_project_access(project_id) and created_by = auth.uid());
create policy boq_aggregations_update on public.boq_aggregations
  for update to authenticated
  using (public.is_internal() and public.has_project_access(project_id))
  with check (public.is_internal() and public.has_project_access(project_id));
create policy boq_aggregations_delete on public.boq_aggregations
  for delete to authenticated
  using (public.is_internal() and public.has_project_access(project_id));

alter table public.boq_aggregation_items enable row level security;
create policy boq_aggregation_items_select on public.boq_aggregation_items
  for select to authenticated
  using (exists (
    select 1 from public.boq_aggregations a
    where a.id = aggregation_id
      and public.is_internal() and public.has_project_access(a.project_id)
  ));
create policy boq_aggregation_items_write on public.boq_aggregation_items
  for all to authenticated
  using (exists (
    select 1 from public.boq_aggregations a
    where a.id = aggregation_id
      and public.is_internal() and public.has_project_access(a.project_id)
  ))
  with check (exists (
    select 1 from public.boq_aggregations a
    where a.id = aggregation_id
      and public.is_internal() and public.has_project_access(a.project_id)
  ));
