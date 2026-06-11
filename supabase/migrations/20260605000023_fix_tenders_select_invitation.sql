-- =============================================================================
-- 20260605000023_fix_tenders_select_invitation.sql
-- Fix tenders_select: the inlined invitation check used an unqualified `id`,
-- which Postgres bound to the innermost scope (tender_invitations.id) rather
-- than tenders.id. The predicate `inv.tender_id = inv.id` is always false, so
-- invited contractors could never SELECT their tender — opening the tender from
-- a "Invitation to bid" notification 404'd. Qualify it as tenders.id.
-- =============================================================================

drop policy if exists tenders_select on public.tenders;
create policy tenders_select on public.tenders
  for select to authenticated
  using (
    public.has_project_access(project_id)
    or exists (
      select 1 from public.tender_invitations inv
      where inv.tender_id = tenders.id and inv.contractor_id = auth.uid()
    )
  );
