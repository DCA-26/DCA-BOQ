-- =============================================================================
-- 20260617000002_negotiation_versions.sql
-- Version history for the internal NEGOTIATION workspace (migration
-- 20260617000001). Every time a managing user saves a negotiation we append an
-- immutable snapshot here, so each round of negotiation is preserved with its
-- discounts, per-line rates and resulting total — mirroring boq_versions.
--
-- Depends on: 20260617000001_tender_negotiations.sql (apply that FIRST).
-- =============================================================================

create table public.tender_negotiation_versions (
  id                      uuid primary key default gen_random_uuid(),
  negotiation_id          uuid not null references public.tender_negotiations(id) on delete cascade,
  version_number          int  not null,
  status                  text not null default 'draft'
                            check (status in ('draft', 'finalized')),
  overall_discount_pct    numeric(6,3)  not null default 0,
  overall_discount_amount numeric(14,2) not null default 0,
  negotiated_total        numeric(14,2) not null default 0,
  notes                   text,
  -- Full snapshot of the round: the per-line negotiated rates + the overall
  -- levers, captured exactly as saved (the live tables can change next round).
  snapshot_data           jsonb not null,
  created_by              uuid references public.profiles(id),
  created_at              timestamptz not null default now(),
  unique (negotiation_id, version_number)
);
create index tender_negotiation_versions_neg_idx
  on public.tender_negotiation_versions (negotiation_id);

-- ===========================================================================
-- RLS — same gate as the parent negotiation: Admin + Sr. Architect with tender
-- access. Versions are append-only history, so there is no update policy.
-- ===========================================================================
alter table public.tender_negotiation_versions enable row level security;

create policy tender_negotiation_versions_select on public.tender_negotiation_versions
  for select to authenticated
  using (
    exists (
      select 1 from public.tender_negotiations n
      where n.id = negotiation_id
        and public.is_sr_or_admin()
        and public.has_tender_access(n.tender_id)
    )
  );

create policy tender_negotiation_versions_insert on public.tender_negotiation_versions
  for insert to authenticated
  with check (
    exists (
      select 1 from public.tender_negotiations n
      where n.id = negotiation_id
        and public.is_sr_or_admin()
        and public.has_tender_access(n.tender_id)
    )
  );

create policy tender_negotiation_versions_delete on public.tender_negotiation_versions
  for delete to authenticated
  using (
    exists (
      select 1 from public.tender_negotiations n
      where n.id = negotiation_id
        and public.is_sr_or_admin()
        and public.has_tender_access(n.tender_id)
    )
  );

grant select, insert, delete on public.tender_negotiation_versions to authenticated;
