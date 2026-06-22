-- =============================================================================
-- 20260612000001_contractor_specializations.sql
-- Adds a trade-domain tag list to profiles so contractor "vendors" can be
-- classified (Civil / Electrical / Plumbing / …) and filtered when inviting
-- them to a tender. Values mirror the boq_type domains (CLAUDE.md §7) and are
-- stored as a plain text[] (validated in the app Zod layer, like other free-list
-- columns) rather than an enum array, to avoid a hard enum coupling.
--
-- Purely additive: NOT NULL DEFAULT '{}' backfills every existing row to "no
-- domains". No RLS change — profiles read/write policies are unchanged. Inline
-- vendor creation (Tenders → Add new vendor) runs through the service-role admin
-- client AFTER a server-side admin/sr_architect role re-check, mirroring the
-- Admin user-management actions (CLAUDE.md §3, §5).
-- =============================================================================

alter table public.profiles
  add column if not exists specializations text[] not null default '{}';

comment on column public.profiles.specializations is
  'Contractor trade domains (boq_type values: civil, electrical, plumbing, interior, hvac, fire_safety, finishing, landscaping, other). Empty for non-contractors.';
