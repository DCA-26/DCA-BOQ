-- =============================================================================
-- 20260605000013_repair_projects_rls.sql
-- FORWARD FIX: project creation failed with Postgres 42501
-- ("new row violates row-level security policy for table projects") for admin
-- AND sr_architect.
--
-- ROOT CAUSE (confirmed by isolating the INSERT path):
-- The server action inserts with `.select("id")`, which PostgREST compiles to
-- `INSERT ... RETURNING id`. When an INSERT/UPDATE has a RETURNING clause,
-- Postgres ALSO applies the table's SELECT policy to the new row (you may not
-- return a row you could not select). The old projects_select policy used
-- has_project_access(id), which runs `EXISTS (SELECT 1 FROM projects WHERE
-- id = <new id> ...)` — a self-query that cannot see the row still being
-- inserted, so it returned false and the RETURNING select-check rejected the
-- statement with 42501. The INSERT WITH CHECK itself was always correct (which
-- is why even `with check (true)` did not help).
--
-- FIX: rewrite projects_select to reference the row's OWN columns directly
-- (sr_architect_id = auth.uid(), is_admin(), a project_team lookup, client email)
-- instead of the self-referential has_project_access(id). Identical security
-- semantics for SELECT, but it evaluates correctly against a not-yet-visible
-- new row, so INSERT/UPDATE ... RETURNING works. Safe to run repeatedly.
-- =============================================================================

alter table public.projects enable row level security;

drop policy if exists projects_select on public.projects;
create policy projects_select on public.projects
  for select to authenticated
  using (
    public.is_admin()
    or sr_architect_id = auth.uid()
    or exists (
      select 1 from public.project_team t
      where t.project_id = projects.id and t.user_id = auth.uid()
    )
    or (client_email is not null and lower(client_email) = lower(public.my_email()))
  );

-- Re-assert the INSERT policy to its canonical definition (idempotent).
drop policy if exists projects_insert on public.projects;
create policy projects_insert on public.projects
  for insert to authenticated
  with check (
    public.is_sr_or_admin()
    and (public.is_admin() or sr_architect_id = auth.uid())
  );
