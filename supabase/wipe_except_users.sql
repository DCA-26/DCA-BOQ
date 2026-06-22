-- =============================================================================
-- WIPE ALL DATA EXCEPT USERS  (for clean end-to-end testing)
-- -----------------------------------------------------------------------------
-- Keeps:  auth.users + public.profiles  (the user accounts only)
-- Clears: EVERYTHING else, including organization_settings, material_library,
--         app_counters (so PROJ/BOQ/TND codes restart at 001), notifications,
--         activity_log, and the whole BOQ/tender/negotiation tree.
--
-- One TRUNCATE statement => Postgres resolves FK ordering itself. CASCADE only
-- flows parent -> child; profiles is never a child of any table below, so it is
-- never affected. RESTART IDENTITY resets serial/identity counters.
--
-- NOTE: after this runs, organization_settings is empty. Because profiles still
-- exist, the first-run setup wizard will NOT re-trigger (it needs BOTH no org
-- AND no profile). Re-create org settings via the Settings page if needed.
-- Paste into the Supabase SQL editor and run.
-- =============================================================================

-- Truncate only the tables that actually exist in this DB, so missing ones
-- (e.g. email_outbox, or the negotiation tables if those migrations weren't
-- applied) are skipped instead of aborting the whole run. One TRUNCATE call
-- => Postgres still resolves FK ordering and CASCADE across the live set.
do $$
declare
  candidates text[] := array[
    'app_counters',
    'organization_settings',
    'material_library',
    'projects',
    'project_team',
    'boqs',
    'boq_sections',
    'boq_items',
    'boq_versions',
    'boq_revision_notes',
    'boq_item_remarks',
    'boq_audit_log',
    'approval_history',
    'client_revision_requests',
    'boq_aggregations',
    'boq_aggregation_items',
    'tenders',
    'tender_invitations',
    'vendor_bids',
    'vendor_bid_items',
    'boq_amendments',
    'tender_negotiations',
    'tender_negotiation_items',
    'tender_negotiation_versions',
    'notifications',
    'activity_log',
    'email_outbox'
  ];
  present text;
begin
  select string_agg(format('public.%I', t), ', ')
    into present
  from unnest(candidates) as t
  where to_regclass(format('public.%I', t)) is not null;

  if present is null then
    raise notice 'No matching tables found — nothing to truncate.';
  else
    execute format('truncate table %s restart identity cascade', present);
    raise notice 'Truncated: %', present;
  end if;
end $$;
