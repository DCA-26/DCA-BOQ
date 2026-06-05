-- =============================================================================
-- 20260605000008_negotiation.sql
-- boq_amendments (line-item negotiation, NOT a version) + RLS.
-- =============================================================================

create table public.boq_amendments (
  id               uuid primary key default gen_random_uuid(),
  boq_id           uuid not null references public.boqs(id) on delete cascade,
  tender_id        uuid not null references public.tenders(id) on delete cascade,
  requested_by     uuid not null references public.profiles(id),   -- contractor
  boq_item_id      uuid not null references public.boq_items(id) on delete cascade,
  original_rate    numeric(14,2) not null,
  proposed_rate    numeric(14,2) not null check (proposed_rate >= 0),
  justification    text,
  status           amendment_status not null default 'pending',
  sr_response_note text,
  created_at       timestamptz not null default now(),
  resolved_at      timestamptz
);
create index boq_amendments_tender_idx     on public.boq_amendments (tender_id);
create index boq_amendments_contractor_idx on public.boq_amendments (requested_by);
create index boq_amendments_status_idx     on public.boq_amendments (status);

-- ---- RLS -------------------------------------------------------------------
alter table public.boq_amendments enable row level security;

-- Contractor sees their own amendments; managing Sr/Admin see all on the tender.
create policy boq_amendments_select on public.boq_amendments
  for select to authenticated
  using (requested_by = auth.uid() or public.manages_tender(tender_id));

-- Only an invited contractor with a submitted bid may propose, and only while
-- the tender is published and before the deadline. (Bid-submitted + repeat-loop
-- nuances are re-checked in the server action; this is the hard DB gate.)
create policy boq_amendments_insert on public.boq_amendments
  for insert to authenticated
  with check (
    public.my_role() = 'contractor'
    and requested_by = auth.uid()
    and exists (
      select 1
      from public.tenders te
      join public.tender_invitations inv
        on inv.tender_id = te.id and inv.contractor_id = auth.uid()
      where te.id = boq_amendments.tender_id
        and te.status = 'published'
        and te.submission_deadline is not null
        and now() < te.submission_deadline
    )
  );

-- Sr/Admin resolve (accept/decline + counter-note). The item-rate update and
-- bid recalc happen in the server action transaction.
create policy boq_amendments_update on public.boq_amendments
  for update to authenticated
  using (public.manages_tender(tender_id))
  with check (public.manages_tender(tender_id));
