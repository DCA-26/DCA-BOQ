-- =============================================================================
-- 20260605000010_masking_views.sql
-- RLS-enforced financial masking views. These are the ONLY way contractors read
-- item/bid data. Both run with the view owner's rights (security_invoker = OFF),
-- so the WHERE clauses below are the authoritative row filter and the CASE
-- expressions are the authoritative column mask.
--
-- Design notes:
--  * boq_items / vendor_bid_items base tables have NO contractor/jr SELECT policy
--    where masking is required, so direct table reads are denied by RLS. All
--    masked reads must go through these views.
--  * For a contractor, every financial / spec field is returned as NULL (not
--    merely hidden in the UI). The contractor-facing query selects only
--    item_name/unit/quantity, so hidden fields are absent from the payload.
-- =============================================================================

-- ===========================================================================
-- boq_items_visible
--   admin/sr/jr/client  -> full fields (row-scoped to project / client email)
--   contractor          -> ONLY item_name, unit, quantity (rest NULL),
--                          rows limited to BOQs whose tender they're invited to.
-- ===========================================================================
create or replace view public.boq_items_visible
with (security_invoker = false) as
select
  i.id,
  i.boq_id,
  i.section_id,
  case when public.my_role() = 'contractor' then null else i.library_item_id end as library_item_id,
  case when public.my_role() = 'contractor' then null else i.item_code      end as item_code,
  i.item_name,
  i.unit,
  i.quantity,
  case when public.my_role() = 'contractor' then null else i.architect_rate end as architect_rate,
  case when public.my_role() = 'contractor' then null else i.gst_percent    end as gst_percent,
  case when public.my_role() = 'contractor' then null else i.length         end as length,
  case when public.my_role() = 'contractor' then null else i.width          end as width,
  case when public.my_role() = 'contractor' then null else i.short_description    end as short_description,
  case when public.my_role() = 'contractor' then null else i.detailed_description end as detailed_description,
  case when public.my_role() = 'contractor' then null else i.amount         end as amount,
  case when public.my_role() = 'contractor' then null else i.gst_amount     end as gst_amount,
  case when public.my_role() = 'contractor' then null else i.total_with_gst end as total_with_gst,
  i.display_order,
  case when public.my_role() = 'contractor' then null else i.remarks        end as remarks
from public.boq_items i
where
  public.has_boq_access(i.boq_id)
  or (
    public.my_role() = 'contractor'
    and exists (
      select 1
      from public.tenders te
      join public.tender_invitations inv
        on inv.tender_id = te.id and inv.contractor_id = auth.uid()
      where te.boq_id = i.boq_id
        and te.status in ('published','under_evaluation','awarded')
    )
  );

-- ===========================================================================
-- vendor_bid_items_visible
--   contractor   -> only their own bid rows, with their quoted rate/amount
--   admin/sr     -> all rows (project-scoped), full rates
--   jr_architect -> rows (project-scoped) but quoted_rate/quoted_amount = NULL
--   client       -> nothing
-- ===========================================================================
create or replace view public.vendor_bid_items_visible
with (security_invoker = false) as
select
  vbi.id,
  vbi.bid_id,
  vbi.boq_item_id,
  case when public.my_role() = 'jr_architect' then null else vbi.quoted_rate   end as quoted_rate,
  case when public.my_role() = 'jr_architect' then null else vbi.quoted_amount end as quoted_amount,
  vbi.remarks
from public.vendor_bid_items vbi
where
  -- contractor: only own bid rows
  exists (
    select 1 from public.vendor_bids b
    where b.id = vbi.bid_id and b.contractor_id = auth.uid()
  )
  -- internal staff (admin/sr/jr): project-scoped
  or (
    public.is_internal()
    and exists (
      select 1 from public.vendor_bids b
      join public.tenders te on te.id = b.tender_id
      where b.id = vbi.bid_id and public.has_project_access(te.project_id)
    )
  );

-- Expose views to authenticated; never to anon.
revoke all on public.boq_items_visible        from anon;
revoke all on public.vendor_bid_items_visible from anon;
grant select on public.boq_items_visible        to authenticated;
grant select on public.vendor_bid_items_visible to authenticated;
