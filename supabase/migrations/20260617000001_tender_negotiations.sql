-- =============================================================================
-- 20260617000001_tender_negotiations.sql
-- Internal post-bid NEGOTIATION workspace (Admin + Sr. Architect only).
--
-- Distinct from boq_amendments (migration 8), which is the *contractor-driven*
-- line-item negotiation that happens DURING the bid window. This feature lets
-- internal staff negotiate a chosen submitted bid DOWN after bids are in, by
-- applying discounts at two levels:
--   • item level   — a negotiated_rate per line (tender_negotiation_items)
--   • overall level — a % cascade and/or a lump-sum ₹ reduction on the total
--                     (overall_discount_pct / overall_discount_amount)
--
-- The original vendor_bids / vendor_bid_items rows are NEVER touched — the
-- negotiated figures live here, alongside the bid, for a clean audit trail.
-- =============================================================================

-- ===========================================================================
-- tender_negotiations — one negotiation per (tender, bid) being negotiated.
-- ===========================================================================
create table public.tender_negotiations (
  id                      uuid primary key default gen_random_uuid(),
  tender_id               uuid not null references public.tenders(id) on delete cascade,
  bid_id                  uuid not null references public.vendor_bids(id) on delete cascade,
  status                  text not null default 'draft'
                            check (status in ('draft', 'finalized')),
  overall_discount_pct    numeric(6,3) not null default 0
                            check (overall_discount_pct >= 0 and overall_discount_pct <= 100),
  overall_discount_amount numeric(14,2) not null default 0
                            check (overall_discount_amount >= 0),
  notes                   text,
  created_by              uuid references public.profiles(id),
  finalized_by            uuid references public.profiles(id),
  finalized_at            timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  unique (tender_id, bid_id)
);
create index tender_negotiations_tender_idx on public.tender_negotiations (tender_id);
create index tender_negotiations_bid_idx    on public.tender_negotiations (bid_id);

create trigger tender_negotiations_set_updated_at
  before update on public.tender_negotiations
  for each row execute function public.set_updated_at();

-- ===========================================================================
-- tender_negotiation_items — the negotiated per-line rate. negotiated_amount is
-- computed in the DB (negotiated_rate × boq_item.quantity) — never trusted from
-- the client, mirroring vendor_bid_items.calc_quoted_amount.
-- ===========================================================================
create table public.tender_negotiation_items (
  id                uuid primary key default gen_random_uuid(),
  negotiation_id    uuid not null references public.tender_negotiations(id) on delete cascade,
  bid_item_id       uuid not null references public.vendor_bid_items(id) on delete cascade,
  boq_item_id       uuid not null references public.boq_items(id) on delete cascade,
  negotiated_rate   numeric(14,2) not null default 0 check (negotiated_rate >= 0),
  negotiated_amount numeric(14,2) not null default 0,
  remarks           text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (negotiation_id, bid_item_id)
);
create index tender_negotiation_items_neg_idx on public.tender_negotiation_items (negotiation_id);

create trigger tender_negotiation_items_set_updated_at
  before update on public.tender_negotiation_items
  for each row execute function public.set_updated_at();

create or replace function public.calc_negotiated_amount()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_qty numeric(14,3);
begin
  select quantity into v_qty from public.boq_items where id = new.boq_item_id;
  new.negotiated_amount := round(new.negotiated_rate * coalesce(v_qty, 0), 2);
  return new;
end;
$$;
create trigger tender_negotiation_items_calc_amount
  before insert or update on public.tender_negotiation_items
  for each row execute function public.calc_negotiated_amount();

-- ===========================================================================
-- RLS — Admin + Sr. Architect with project access ONLY. Jr. Architect, clients
-- and contractors get no policy here, so the negotiation surface is invisible to
-- them (mirrors vendor_bids: is_sr_or_admin() + has_tender_access()).
-- ===========================================================================
alter table public.tender_negotiations enable row level security;

create policy tender_negotiations_select on public.tender_negotiations
  for select to authenticated
  using (public.is_sr_or_admin() and public.has_tender_access(tender_id));

create policy tender_negotiations_insert on public.tender_negotiations
  for insert to authenticated
  with check (
    public.is_sr_or_admin()
    and public.has_tender_access(tender_id)
    and created_by = auth.uid()
  );

create policy tender_negotiations_update on public.tender_negotiations
  for update to authenticated
  using (public.is_sr_or_admin() and public.has_tender_access(tender_id))
  with check (public.is_sr_or_admin() and public.has_tender_access(tender_id));

create policy tender_negotiations_delete on public.tender_negotiations
  for delete to authenticated
  using (public.is_sr_or_admin() and public.has_tender_access(tender_id));

alter table public.tender_negotiation_items enable row level security;

create policy tender_negotiation_items_all on public.tender_negotiation_items
  for all to authenticated
  using (
    exists (
      select 1 from public.tender_negotiations n
      where n.id = negotiation_id
        and public.is_sr_or_admin()
        and public.has_tender_access(n.tender_id)
    )
  )
  with check (
    exists (
      select 1 from public.tender_negotiations n
      where n.id = negotiation_id
        and public.is_sr_or_admin()
        and public.has_tender_access(n.tender_id)
    )
  );

-- Explicit grants (default privileges cover later tables on most instances, but
-- be explicit — see migration 12's rationale).
grant select, insert, update, delete on public.tender_negotiations to authenticated;
grant select, insert, update, delete on public.tender_negotiation_items to authenticated;
