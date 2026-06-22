-- =============================================================================
-- 20260611000001_notifications_realtime.sql
-- Enable Postgres realtime on notifications so the sidebar unread badge updates
-- live the moment a notification is inserted/read/deleted for the current user.
-- Realtime still honours RLS (notifications_select), so each session only ever
-- receives change events for its own rows (user_id = auth.uid()).
-- =============================================================================

-- Deliver full row data on UPDATE/DELETE (needed for client-side filtering).
alter table public.notifications replica identity full;

-- Add the table to Supabase's realtime publication (idempotent guard).
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
