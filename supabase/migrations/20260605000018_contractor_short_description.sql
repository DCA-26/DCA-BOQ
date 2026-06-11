-- =============================================================================
-- 20260605000018_contractor_short_description.sql
-- Change 4 (v2): expose item short_description to contractors.
--
-- CLAUDE.md §6 (v2 source of truth) redefines the contractor projection of
-- boq_items_visible as: item_name, unit, quantity, short_description.
-- short_description is the human-readable line description a bidder needs to
-- quote against, so it is now UN-masked for contractors. detailed_description
-- and every financial field stay masked (NULL) — no rate/amount/spec leak.
--
-- Purely a column-mask change: same rows, same WHERE clause, same
-- security_invoker = false owner-rights evaluation as migration 10.
-- =============================================================================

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
  -- short_description is part of the contractor projection (v2) — visible to all.
  i.short_description,
  -- detailed_description remains internal/client-only.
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

-- Re-grant (create or replace preserves grants, but keep this explicit/idempotent).
revoke all on public.boq_items_visible from anon;
grant select on public.boq_items_visible to authenticated;
