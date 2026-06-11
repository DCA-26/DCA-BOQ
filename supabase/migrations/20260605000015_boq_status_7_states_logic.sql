-- =============================================================================
-- 20260605000015_boq_status_7_states_logic.sql
-- Update DB logic for the v2 7-state BOQ machine. Renaming an enum value does NOT
-- rewrite function/policy bodies, so the string literals must be updated here.
-- Runs after migration 14 so the new labels (sr_approved, client_revision) are
-- committed and usable.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Version snapshots now fire on entry into pending_sr_review (submit/resubmit)
-- and client_approved (CLAUDE.md §9).
-- ---------------------------------------------------------------------------
create or replace function public.snapshot_boq_version()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_next int;
  v_snapshot jsonb;
begin
  -- Only on a transition INTO pending_sr_review or client_approved.
  if not (new.status in ('pending_sr_review','client_approved')
          and new.status is distinct from old.status) then
    return new;
  end if;

  select coalesce(max(version_number), 0) + 1
    into v_next
    from public.boq_versions where boq_id = new.id;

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

-- ---------------------------------------------------------------------------
-- Client read access now covers the v2 client-facing statuses: a matched client
-- sees their BOQ once it is with them for review, while they have it back for a
-- revision, and after they've approved it.
-- ---------------------------------------------------------------------------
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
          and b.status in ('client_review','client_revision','client_approved')
        )
      )
  )
$$;

-- ---------------------------------------------------------------------------
-- The client only acts from client_review (approve -> client_approved, or
-- request revision -> client_revision). The server action validates the exact
-- transition; this policy is the boundary.
-- ---------------------------------------------------------------------------
drop policy if exists boqs_update_client on public.boqs;
create policy boqs_update_client on public.boqs
  for update to authenticated
  using (
    public.my_role() = 'client'
    and client_email is not null
    and lower(client_email) = lower(public.my_email())
    and status = 'client_review'
  )
  with check (
    public.my_role() = 'client'
    and client_email is not null
    and lower(client_email) = lower(public.my_email())
  );
