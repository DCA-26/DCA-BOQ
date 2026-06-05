-- =============================================================================
-- 20260605000007_tender_bids.sql
-- tenders, tender_invitations, vendor_bids, vendor_bid_items
-- + access helpers + quoted_amount trigger + RLS.
-- =============================================================================

-- ===========================================================================
-- tenders
-- ===========================================================================
create table public.tenders (
  id                  uuid primary key default gen_random_uuid(),
  boq_id              uuid not null references public.boqs(id) on delete cascade,
  project_id          uuid not null references public.projects(id) on delete cascade,
  tender_number       text unique,                        -- TND-YYYY-NNN (auto)
  title               text not null,
  description         text,
  status              tender_status not null default 'draft',
  created_by          uuid references public.profiles(id),
  submission_deadline timestamptz,
  site_visit_required boolean not null default false,
  bid_bond_required   boolean not null default false,
  bid_bond_amount     numeric(14,2) check (bid_bond_amount is null or bid_bond_amount >= 0),
  terms_conditions    text,
  awarded_bid_id      uuid,                                -- set on award (FK added later)
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index tenders_boq_idx     on public.tenders (boq_id);
create index tenders_project_idx on public.tenders (project_id);
create index tenders_status_idx  on public.tenders (status);

create trigger tenders_set_updated_at
  before update on public.tenders
  for each row execute function public.set_updated_at();

create or replace function public.gen_tender_number()
returns trigger language plpgsql security definer set search_path = public as $$
declare yr text := to_char(current_date, 'YYYY');
begin
  if new.tender_number is null then
    new.tender_number := 'TND-' || yr || '-' ||
                         lpad(public.next_seq('TND-' || yr)::text, 3, '0');
  end if;
  return new;
end;
$$;
create trigger tenders_gen_number
  before insert on public.tenders
  for each row execute function public.gen_tender_number();

-- ===========================================================================
-- tender_invitations
-- ===========================================================================
create table public.tender_invitations (
  id            uuid primary key default gen_random_uuid(),
  tender_id     uuid not null references public.tenders(id) on delete cascade,
  contractor_id uuid not null references public.profiles(id) on delete cascade,
  invited_by    uuid references public.profiles(id),
  invited_at    timestamptz not null default now(),
  email_sent_at timestamptz,
  status        invitation_status not null default 'invited',
  viewed_at     timestamptz,
  unique (tender_id, contractor_id)
);
create index tender_invitations_tender_idx     on public.tender_invitations (tender_id);
create index tender_invitations_contractor_idx on public.tender_invitations (contractor_id);

-- ===========================================================================
-- vendor_bids
-- ===========================================================================
create table public.vendor_bids (
  id                  uuid primary key default gen_random_uuid(),
  tender_id           uuid not null references public.tenders(id) on delete cascade,
  contractor_id       uuid not null references public.profiles(id) on delete cascade,
  status              bid_status not null default 'draft',
  total_quoted_amount numeric(14,2) not null default 0,
  remarks             text,
  submitted_at        timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (tender_id, contractor_id)
);
create index vendor_bids_tender_idx     on public.vendor_bids (tender_id);
create index vendor_bids_contractor_idx on public.vendor_bids (contractor_id);

create trigger vendor_bids_set_updated_at
  before update on public.vendor_bids
  for each row execute function public.set_updated_at();

-- Now that vendor_bids exists, wire the award FK on tenders.
alter table public.tenders
  add constraint tenders_awarded_bid_fk
  foreign key (awarded_bid_id) references public.vendor_bids(id);

-- ===========================================================================
-- vendor_bid_items
-- quoted_amount = quoted_rate × boq_item.quantity. A generated column cannot
-- reference another table, so a BEFORE trigger computes it from the linked item
-- (DB remains the source of truth — never trusted from the client).
-- ===========================================================================
create table public.vendor_bid_items (
  id            uuid primary key default gen_random_uuid(),
  bid_id        uuid not null references public.vendor_bids(id) on delete cascade,
  boq_item_id   uuid not null references public.boq_items(id) on delete cascade,
  quoted_rate   numeric(14,2) not null default 0 check (quoted_rate >= 0),
  quoted_amount numeric(14,2) not null default 0,
  remarks       text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (bid_id, boq_item_id)
);
create index vendor_bid_items_bid_idx  on public.vendor_bid_items (bid_id);
create index vendor_bid_items_item_idx on public.vendor_bid_items (boq_item_id);

create trigger vendor_bid_items_set_updated_at
  before update on public.vendor_bid_items
  for each row execute function public.set_updated_at();

create or replace function public.calc_quoted_amount()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_qty numeric(14,3);
begin
  select quantity into v_qty from public.boq_items where id = new.boq_item_id;
  new.quoted_amount := round(new.quoted_rate * coalesce(v_qty, 0), 2);
  return new;
end;
$$;
create trigger vendor_bid_items_calc_amount
  before insert or update on public.vendor_bid_items
  for each row execute function public.calc_quoted_amount();

-- Keep vendor_bids.total_quoted_amount in sync with its items.
create or replace function public.recalc_bid_total()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_bid uuid := coalesce(new.bid_id, old.bid_id);
begin
  update public.vendor_bids b
  set total_quoted_amount = coalesce((
        select sum(i.quoted_amount) from public.vendor_bid_items i where i.bid_id = b.id
      ), 0)
  where b.id = v_bid;
  return null;
end;
$$;
create trigger vendor_bid_items_recalc_total
  after insert or update or delete on public.vendor_bid_items
  for each row execute function public.recalc_bid_total();

-- ===========================================================================
-- Tender access helpers
-- ===========================================================================
create or replace function public.has_tender_access(p_tender uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.tenders te
    where te.id = p_tender
      and (
        public.has_project_access(te.project_id)
        or exists (
          select 1 from public.tender_invitations inv
          where inv.tender_id = te.id and inv.contractor_id = auth.uid()
        )
      )
  )
$$;

create or replace function public.manages_tender(p_tender uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.tenders te
    where te.id = p_tender and public.has_project_access(te.project_id) and public.is_internal()
  )
$$;

grant execute on function public.has_tender_access(uuid), public.manages_tender(uuid) to authenticated;

-- ===========================================================================
-- RLS
-- ===========================================================================

-- ---- tenders ---------------------------------------------------------------
alter table public.tenders enable row level security;
create policy tenders_select on public.tenders
  for select to authenticated
  using (public.has_tender_access(id));
create policy tenders_insert on public.tenders
  for insert to authenticated
  with check (public.is_internal() and public.has_project_access(project_id) and created_by = auth.uid());
create policy tenders_update on public.tenders
  for update to authenticated
  using (public.manages_tender(id))
  with check (public.manages_tender(id));
create policy tenders_delete on public.tenders
  for delete to authenticated
  using (public.owns_project(project_id) and status = 'draft');

-- ---- tender_invitations ----------------------------------------------------
alter table public.tender_invitations enable row level security;
-- Internal staff (project-scoped) see all invitations; a contractor sees only
-- their own invitation rows.
create policy tender_invitations_select on public.tender_invitations
  for select to authenticated
  using (public.manages_tender(tender_id) or contractor_id = auth.uid());
create policy tender_invitations_insert on public.tender_invitations
  for insert to authenticated
  with check (public.manages_tender(tender_id));
create policy tender_invitations_delete on public.tender_invitations
  for delete to authenticated
  using (public.manages_tender(tender_id));
-- Contractor may update their own invitation (mark viewed/declined); internal may update too.
create policy tender_invitations_update on public.tender_invitations
  for update to authenticated
  using (public.manages_tender(tender_id) or contractor_id = auth.uid())
  with check (public.manages_tender(tender_id) or contractor_id = auth.uid());

-- ---- vendor_bids -----------------------------------------------------------
-- A contractor sees/writes only their own bid. Admin/Sr (project-scoped) see all
-- bids. Jr. Architect is excluded entirely (no bid visibility per RBAC).
alter table public.vendor_bids enable row level security;
create policy vendor_bids_select on public.vendor_bids
  for select to authenticated
  using (
    contractor_id = auth.uid()
    or (public.is_sr_or_admin() and public.has_tender_access(tender_id))
  );
create policy vendor_bids_insert on public.vendor_bids
  for insert to authenticated
  with check (
    public.my_role() = 'contractor'
    and contractor_id = auth.uid()
    and exists (
      select 1 from public.tender_invitations inv
      where inv.tender_id = vendor_bids.tender_id and inv.contractor_id = auth.uid()
    )
  );
-- Contractor edits their own bid (draft -> submit/withdraw handled in server action).
create policy vendor_bids_update on public.vendor_bids
  for update to authenticated
  using (contractor_id = auth.uid())
  with check (contractor_id = auth.uid());

-- ---- vendor_bid_items ------------------------------------------------------
-- Base table: contractor (own bid) + Admin/Sr (project-scoped). Jr gets NO
-- policy here => no direct access; Jr reads via vendor_bid_items_visible (which
-- masks quoted_rate to NULL). Other contractors' rows are invisible.
alter table public.vendor_bid_items enable row level security;
create policy vendor_bid_items_select on public.vendor_bid_items
  for select to authenticated
  using (
    exists (
      select 1 from public.vendor_bids b
      where b.id = bid_id
        and (
          b.contractor_id = auth.uid()
          or (public.is_sr_or_admin() and public.has_tender_access(b.tender_id))
        )
    )
  );
create policy vendor_bid_items_write on public.vendor_bid_items
  for all to authenticated
  using (exists (
    select 1 from public.vendor_bids b
    where b.id = bid_id and b.contractor_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.vendor_bids b
    where b.id = bid_id and b.contractor_id = auth.uid()
  ));
