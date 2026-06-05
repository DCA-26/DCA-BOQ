# DATA_MODEL.md — Schema Reference

All tables have RLS enabled. Financial masking is done through views, never the frontend.

---

## Identity & projects

### profiles
`id (UUID, FK auth.users)` · `full_name` · `email` · `role` (admin/sr_architect/jr_architect/client/contractor) · `company_name` · `phone` · `is_active (bool)`

### projects
`id` · `project_code` (auto `PROJ-YYYY-NNN`) · `name` · `description` · `location` · `type` · `status` (active/on_hold/completed/archived) · `sr_architect_id (FK profiles)` · `client_email` · `client_name` · `budget_estimate` · `start_date` · `end_date`
RLS: Sr. sees own; Jr. via `project_team`; client via `client_email`; admin all.

### project_team
`id` · `project_id` · `user_id` · `role_in_project` · `assigned_by`
Jr. Architect sees a project only if a row here matches their `user_id`.

---

## Material library

### material_library
`id` · `item_code` (auto `LIB-CAT-NNN`) · `item_name` · `category` (Civil/Electrical/Interior/Plumbing/HVAC/Fire Safety/Finishing/Landscaping) · `sub_category` · `unit` · `standard_rate` · `gst_percent` (0/5/9/12/18/28) · `description` · `is_active`
Reference only — copied into BOQ items on import, then independent.

---

## BOQ core

### boqs
`id` · `project_id` · `boq_number` (auto `BOQ-YYYY-NNN`) · `title` · `description` · `status` (draft/internal_review/client_dispatched/revision_required/finalized) · `created_by` · `reviewed_by` · `client_email` · `client_name` · `dispatch_date` · `client_revision_note` · `revision_count` · `subtotal` · `total_gst` · `grand_total` · `terms_conditions` · `validity_days`

### boq_sections
`id` · `boq_id` · `section_type` (Civil/Electrical/Plumbing/Interior/HVAC/Fire Safety/Finishing/Landscaping/Other) · `section_name` · `display_order` · `section_total`
`section_type` classifies the section (e.g. a "Civil Work" section is type `Civil`). It drives the calculation path (interior types use length × width; others use quantity × rate) and lets reports group/filter by trade.

### boq_items
`id` · `boq_id` · `section_id` · `library_item_id (nullable)` · `item_code` · `item_name` · `unit` · `quantity` · `architect_rate` · `gst_percent` · `length (nullable)` · `width (nullable)` · `short_description` · `detailed_description` · `amount (generated)` · `gst_amount (generated)` · `total_with_gst (generated)` · `display_order` · `remarks`
Two description levels:
- `short_description` — system default, one-line summary shown by default in tables and the contractor tender view (e.g. "Vitrified tile 600×600").
- `detailed_description` — optional rich material spec: dimensions, colour, size, finish, brand/grade, etc. (e.g. "Vitrified glazed tile, 600×600mm, matte ivory, 9mm thick, premium grade"). Shown on expand and in detailed PDF/Excel exports.

---

## Versioning & audit

### boq_versions
`id` · `boq_id` · `version_number` · `snapshot (JSONB — full denormalized BOQ)` · `status_at_snapshot` · `triggered_by` · `created_at`
Written on every entry into `internal_review` and on `finalized`. Read-only.

### boq_revision_notes
`id` · `boq_id` · `version_number` · `note_text` · `created_by` · `created_at`

### boq_item_remarks
`id` · `boq_id` · `boq_item_id` · `client_email` · `remark_text` · `is_resolved` · `created_at`

### boq_audit_log
`id` · `boq_id` · `boq_item_id` · `field` · `old_value` · `new_value` · `changed_by` · `created_at`
Trigger on `boq_items` UPDATE for `architect_rate`, `quantity`, `gst_percent`.

---

## Aggregator

### boq_aggregations
`id` · `project_id` · `aggregation_name` · `created_by` · `created_at`

### boq_aggregation_items
`id` · `aggregation_id` · `boq_id` · `included (bool)`

---

## Tender & bids

### tenders
`id` · `boq_id` · `project_id` · `tender_number` (auto `TND-YYYY-NNN`) · `title` · `description` · `status` (draft/published/under_evaluation/awarded/cancelled) · `created_by` · `submission_deadline` · `site_visit_required` · `bid_bond_required` · `bid_bond_amount` · `terms_conditions`

### tender_invitations
`id` · `tender_id` · `contractor_id` · `invited_by` · `invited_at` · `email_sent_at` · `status` (invited/viewed/bid_submitted/declined) · `viewed_at`

### vendor_bids
`id` · `tender_id` · `contractor_id` · `status` (draft/submitted/withdrawn) · `total_quoted_amount` · `remarks` · `submitted_at`

### vendor_bid_items
`id` · `bid_id` · `boq_item_id` · `quoted_rate` · `quoted_amount (generated)` · `remarks`

---

## Negotiation

### boq_amendments
`id` · `boq_id` · `tender_id` · `requested_by (contractor_id)` · `boq_item_id` · `original_rate` · `proposed_rate` · `justification` · `status` (pending/accepted/declined) · `sr_response_note` · `created_at` · `resolved_at`
Writable only when `tender.status = published AND NOW() < submission_deadline`. Not a version.

---

## Notifications

### notifications
`id` · `user_id` · `type` · `title` · `message` · `reference_id` · `reference_type` · `is_read` · `email_sent` · `created_at`

---

## Required views (RLS-enforced masking)

### boq_items_visible
Returns full fields for admin/sr_architect/jr_architect/client. For contractor returns ONLY `item_name, unit, quantity` — hidden fields absent from payload.

### vendor_bid_items_visible
`quoted_rate = NULL` for jr_architect. Contractor sees only their own bid's rows.

---

## Auto-generated identifiers

| Entity | Format | Example |
|--------|--------|---------|
| Project | PROJ-YYYY-NNN | PROJ-2026-001 |
| Library item | LIB-CAT-NNN | LIB-CIVIL-001 |
| BOQ | BOQ-YYYY-NNN | BOQ-2026-001 |
| Tender | TND-YYYY-NNN | TND-2026-001 |
