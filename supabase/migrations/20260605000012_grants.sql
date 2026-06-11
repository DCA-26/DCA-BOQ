-- =============================================================================
-- 20260605000012_grants.sql
-- Table/sequence privileges for the Supabase `authenticated` (and read-only
-- `anon`) roles.
--
-- WHY THIS EXISTS:
-- RLS only restricts access *within* privileges already granted to a role — it
-- never grants them. The earlier migrations enabled RLS and wrote policies but
-- relied on Supabase's default privileges for the actual GRANTs. On instances
-- where those defaults only cover SELECT, every INSERT/UPDATE/DELETE fails with
-- "permission denied for table ..." even when the RLS policy would allow the row
-- (symptom: project creation denied for BOTH admin and sr_architect though the
-- RLS `with check` evaluates true). This migration makes the grants explicit.
--
-- This is the standard Supabase posture: grant broadly to `authenticated`, then
-- let RLS gate every row. Tables that must stay locked (e.g. app_counters) keep
-- RLS ON with no policies, so the grant below cannot expose them — only their
-- SECURITY DEFINER helper functions can touch them.
-- =============================================================================

grant usage on schema public to authenticated, anon;

-- Authenticated users: full DML, gated by each table's RLS policies.
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Anonymous (pre-login) role: read-only; RLS still applies.
grant select on all tables in schema public to anon;

-- Apply the same grants automatically to any tables/sequences created later.
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public
  grant usage, select on sequences to authenticated;
alter default privileges in schema public
  grant select on tables to anon;
