-- =============================================================================
-- Change: Organization logo upload (Admin Settings).
--
-- Adds a public Storage bucket `org-assets` to hold the organization logo
-- (PNG/JPG). The public URL is saved into organization_settings.org_logo_url
-- and shown in the sidebar brand + on generated documents.
--
-- Access: public READ (the logo is app-wide chrome, also shown to clients &
-- contractors); only Admin may write/replace/delete, mirroring the Settings
-- page guard (CLAUDE.md §11). Writes are gated by public.is_admin().
-- =============================================================================

insert into storage.buckets (id, name, public)
values ('org-assets', 'org-assets', true)
on conflict (id) do nothing;

-- Public read — anyone (incl. anon) can fetch the logo by URL.
drop policy if exists org_assets_public_read on storage.objects;
create policy org_assets_public_read on storage.objects
  for select to public
  using (bucket_id = 'org-assets');

-- Admin-only write/replace/delete.
drop policy if exists org_assets_admin_insert on storage.objects;
create policy org_assets_admin_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'org-assets' and public.is_admin());

drop policy if exists org_assets_admin_update on storage.objects;
create policy org_assets_admin_update on storage.objects
  for update to authenticated
  using (bucket_id = 'org-assets' and public.is_admin())
  with check (bucket_id = 'org-assets' and public.is_admin());

drop policy if exists org_assets_admin_delete on storage.objects;
create policy org_assets_admin_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'org-assets' and public.is_admin());
