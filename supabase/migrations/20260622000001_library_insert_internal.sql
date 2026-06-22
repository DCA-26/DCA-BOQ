-- =============================================================================
-- 20260622000001_library_insert_internal.sql
-- Allow all internal staff (incl. Jr. Architects) to ADD material library items,
-- so a manually-entered BOQ item can be saved straight into the catalogue from
-- the BOQ editor. Editing existing items and soft-delete (UPDATE) remain
-- Admin + Sr only — that policy is intentionally left unchanged.
-- =============================================================================

drop policy if exists material_library_insert on public.material_library;

create policy material_library_insert on public.material_library
  for insert to authenticated
  with check (public.is_internal());
