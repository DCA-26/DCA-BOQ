-- =============================================================================
-- 20260605000022_repair_tenders_rls.sql
-- Inlines RLS policies on the `tenders` table to prevent 42501 (Permission Denied)
-- errors caused by Postgres self-querying the same table during INSERT...RETURNING
-- or UPDATE...RETURNING clauses.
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

-- Idempotent re-assertion of the insert policy (already uses columns directly)
drop policy if exists tenders_insert on public.tenders;
create policy tenders_insert on public.tenders
  for insert to authenticated
  with check (
    public.is_internal() 
    and public.has_project_access(project_id) 
    and created_by = auth.uid()
  );

drop policy if exists tenders_update on public.tenders;
create policy tenders_update on public.tenders
  for update to authenticated
  using (public.is_internal() and public.has_project_access(project_id))
  with check (public.is_internal() and public.has_project_access(project_id));

-- Delete policy already uses columns directly, but asserting for completeness
drop policy if exists tenders_delete on public.tenders;
create policy tenders_delete on public.tenders
  for delete to authenticated
  using (public.owns_project(project_id) and status = 'draft');
