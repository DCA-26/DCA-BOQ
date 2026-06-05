-- =============================================================================
-- 20260605000005_versioning_audit.sql
-- boq_versions, boq_revision_notes, boq_item_remarks, boq_audit_log
-- + version-snapshot trigger + item audit trigger + RLS.
-- =============================================================================

-- ===========================================================================
-- boq_versions  (frozen JSONB snapshots, read-only forever)
-- ===========================================================================
create table public.boq_versions (
  id                 uuid primary key default gen_random_uuid(),
  boq_id             uuid not null references public.boqs(id) on delete cascade,
  version_number     integer not null,
  snapshot           jsonb not null,
  status_at_snapshot boq_status not null,
  triggered_by       uuid references public.profiles(id),
  created_at         timestamptz not null default now(),
  unique (boq_id, version_number)
);
create index boq_versions_boq_idx on public.boq_versions (boq_id);

-- ===========================================================================
-- boq_revision_notes
-- ===========================================================================
create table public.boq_revision_notes (
  id             uuid primary key default gen_random_uuid(),
  boq_id         uuid not null references public.boqs(id) on delete cascade,
  version_number integer,
  note_text      text not null,
  created_by     uuid references public.profiles(id),
  created_at     timestamptz not null default now()
);
create index boq_revision_notes_boq_idx on public.boq_revision_notes (boq_id);

-- ===========================================================================
-- boq_item_remarks  (client per-item remarks during revision)
-- ===========================================================================
create table public.boq_item_remarks (
  id           uuid primary key default gen_random_uuid(),
  boq_id       uuid not null references public.boqs(id) on delete cascade,
  boq_item_id  uuid not null references public.boq_items(id) on delete cascade,
  client_email text not null,
  remark_text  text not null,
  is_resolved  boolean not null default false,
  created_at   timestamptz not null default now()
);
create index boq_item_remarks_boq_idx on public.boq_item_remarks (boq_id);

-- ===========================================================================
-- boq_audit_log  (rate/qty/gst changes on items)
-- ===========================================================================
create table public.boq_audit_log (
  id          uuid primary key default gen_random_uuid(),
  boq_id      uuid not null references public.boqs(id) on delete cascade,
  boq_item_id uuid references public.boq_items(id) on delete set null,
  field       text not null,
  old_value   text,
  new_value   text,
  changed_by  uuid references public.profiles(id),
  created_at  timestamptz not null default now()
);
create index boq_audit_log_boq_idx on public.boq_audit_log (boq_id);

-- ===========================================================================
-- Version snapshot trigger: write a frozen JSONB snapshot on EVERY entry into
-- internal_review and on finalized. v1 = first submit; increments thereafter.
-- ===========================================================================
create or replace function public.snapshot_boq_version()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_next int;
  v_snapshot jsonb;
begin
  -- Only on a transition INTO internal_review or finalized.
  if not (new.status in ('internal_review','finalized')
          and new.status is distinct from old.status) then
    return new;
  end if;

  select coalesce(max(version_number), 0) + 1
    into v_next
    from public.boq_versions where boq_id = new.id;

  -- Denormalised snapshot: header + sections (each with its items).
  select jsonb_build_object(
    'boq', to_jsonb(new),
    'sections', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'section', to_jsonb(s),
                 'items', coalesce((
                   select jsonb_agg(to_jsonb(i) order by i.display_order)
                   from public.boq_items i where i.section_id = s.id
                 ), '[]'::jsonb)
               ) order by s.display_order)
      from public.boq_sections s where s.boq_id = new.id
    ), '[]'::jsonb)
  ) into v_snapshot;

  insert into public.boq_versions (boq_id, version_number, snapshot, status_at_snapshot, triggered_by)
  values (new.id, v_next, v_snapshot, new.status, auth.uid());

  return new;
end;
$$;

create trigger boqs_snapshot_version
  after update on public.boqs
  for each row execute function public.snapshot_boq_version();

-- ===========================================================================
-- Item audit trigger: record changes to architect_rate, quantity, gst_percent.
-- ===========================================================================
create or replace function public.audit_boq_item()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.architect_rate is distinct from old.architect_rate then
    insert into public.boq_audit_log (boq_id, boq_item_id, field, old_value, new_value, changed_by)
    values (new.boq_id, new.id, 'architect_rate', old.architect_rate::text, new.architect_rate::text, auth.uid());
  end if;
  if new.quantity is distinct from old.quantity then
    insert into public.boq_audit_log (boq_id, boq_item_id, field, old_value, new_value, changed_by)
    values (new.boq_id, new.id, 'quantity', old.quantity::text, new.quantity::text, auth.uid());
  end if;
  if new.gst_percent is distinct from old.gst_percent then
    insert into public.boq_audit_log (boq_id, boq_item_id, field, old_value, new_value, changed_by)
    values (new.boq_id, new.id, 'gst_percent', old.gst_percent::text, new.gst_percent::text, auth.uid());
  end if;
  return new;
end;
$$;

create trigger boq_items_audit
  after update on public.boq_items
  for each row execute function public.audit_boq_item();

-- ===========================================================================
-- RLS
-- ===========================================================================

-- ---- boq_versions: internal staff with project access (read-only) ----------
alter table public.boq_versions enable row level security;
create policy boq_versions_select on public.boq_versions
  for select to authenticated
  using (public.is_internal() and public.has_boq_access(boq_id));
-- No insert/update/delete policies: rows are written only by the SECURITY
-- DEFINER snapshot trigger and are immutable thereafter.

-- ---- boq_revision_notes ----------------------------------------------------
alter table public.boq_revision_notes enable row level security;
create policy boq_revision_notes_select on public.boq_revision_notes
  for select to authenticated
  using (public.is_internal() and public.has_boq_access(boq_id));
create policy boq_revision_notes_insert on public.boq_revision_notes
  for insert to authenticated
  with check (public.can_edit_boq(boq_id) and created_by = auth.uid());

-- ---- boq_item_remarks ------------------------------------------------------
alter table public.boq_item_remarks enable row level security;
-- Client sees/creates their own remarks; internal staff see remarks on BOQs
-- they can access and may mark them resolved.
create policy boq_item_remarks_select on public.boq_item_remarks
  for select to authenticated
  using (
    (lower(client_email) = lower(public.my_email()))
    or (public.is_internal() and public.has_boq_access(boq_id))
  );
create policy boq_item_remarks_insert on public.boq_item_remarks
  for insert to authenticated
  with check (
    public.my_role() = 'client'
    and lower(client_email) = lower(public.my_email())
    and public.has_boq_access(boq_id)
  );
create policy boq_item_remarks_update on public.boq_item_remarks
  for update to authenticated
  using (public.is_internal() and public.has_boq_access(boq_id))
  with check (public.is_internal() and public.has_boq_access(boq_id));

-- ---- boq_audit_log: Admin (all) + Sr (own projects). Read-only. ------------
alter table public.boq_audit_log enable row level security;
create policy boq_audit_log_select on public.boq_audit_log
  for select to authenticated
  using (public.is_sr_or_admin() and public.has_boq_access(boq_id));
-- No write policies: rows are inserted only by the SECURITY DEFINER audit trigger.
