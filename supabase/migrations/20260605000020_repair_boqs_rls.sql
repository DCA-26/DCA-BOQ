-- =============================================================================
-- 20260605000020_repair_boqs_rls.sql
-- FORWARD FIX: BOQ creation failed with Postgres 42501
-- ("new row violates row-level security policy for table boqs") for EVERY
-- internal role — admin, sr_architect AND jr_architect — surfacing in the UI as
-- "You don't have permission to do that."
--
-- ROOT CAUSE (identical to the projects bug fixed in migration 13):
-- createBoqAction inserts with `.select("id")`, which PostgREST compiles to
-- `INSERT ... RETURNING id`. When an INSERT/UPDATE carries a RETURNING clause,
-- Postgres ALSO applies the table's SELECT policy to the new row (you may not
-- return a row you could not select). boqs_select used has_boq_access(id), whose
-- body runs `EXISTS (SELECT 1 FROM boqs b WHERE b.id = <new id> ...)` — a
-- self-query that cannot see the row still being inserted, so it returned false
-- and the RETURNING select-check rejected the statement with 42501. The INSERT
-- WITH CHECK itself was always correct, so the row was valid; only the implicit
-- post-insert SELECT failed.
--
-- FIX: rewrite boqs_select to reference the row's OWN columns directly
-- (project_id via has_project_access, plus the client email/status branch)
-- instead of the self-referential has_boq_access(id). has_project_access()
-- queries the projects table (a DIFFERENT table), so it is unaffected by the
-- new boqs row's visibility. Identical security semantics for SELECT, but it
-- evaluates correctly against a not-yet-visible new row, so INSERT ... RETURNING
-- works. has_boq_access(id) is left in place for the other tables that depend on
-- it (boq_sections, boq_items, etc., which are never the table being inserted
-- with a self-referential select policy). Safe to run repeatedly.
--
-- Client status list matches the v2 7-state machine (migration 15):
-- client_review, client_revision, client_approved.
-- =============================================================================

alter table public.boqs enable row level security;

drop policy if exists boqs_select on public.boqs;
create policy boqs_select on public.boqs
  for select to authenticated
  using (
    public.has_project_access(project_id)
    or (
      client_email is not null
      and lower(client_email) = lower(public.my_email())
      and status in ('client_review', 'client_revision', 'client_approved')
    )
  );

-- Re-assert the INSERT policy to its canonical definition (idempotent): only
-- project-scoped internal staff, inserting their own draft.
drop policy if exists boqs_insert on public.boqs;
create policy boqs_insert on public.boqs
  for insert to authenticated
  with check (
    public.is_internal()
    and public.has_project_access(project_id)
    and created_by = auth.uid()
    and status = 'draft'
  );
