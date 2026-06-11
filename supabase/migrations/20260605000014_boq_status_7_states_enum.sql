-- =============================================================================
-- 20260605000014_boq_status_7_states_enum.sql
-- v2 BOQ state machine (CLAUDE.md §9): migrate boq_status 5 -> 7 states.
--   internal_review   -> pending_sr_review   (rename)
--   client_dispatched -> client_review       (rename)
--   finalized         -> client_approved      (rename)
--   revision_required stays
--   + sr_approved       (NEW: Sr approved, before dispatch to client)
--   + client_revision   (NEW: client requested changes, distinct from Sr reject)
--
-- Logic that references the NEW values (functions / policies / triggers) lives in
-- the next migration: Postgres forbids using a freshly-added enum value in the
-- same transaction that added it, so the labels must be committed first.
-- =============================================================================

alter type public.boq_status rename value 'internal_review'   to 'pending_sr_review';
alter type public.boq_status rename value 'client_dispatched' to 'client_review';
alter type public.boq_status rename value 'finalized'         to 'client_approved';

alter type public.boq_status add value if not exists 'sr_approved';
alter type public.boq_status add value if not exists 'client_revision';
