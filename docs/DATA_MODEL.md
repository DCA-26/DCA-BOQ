# DATA_MODEL.md — Schema Reference (Final)

All tables have RLS enabled. Financial masking via views, never frontend.

---

## Identity & org

### profiles
`id (UUID, FK auth.users)` · `full_name` · `email` · `role` (admin/sr_architect/jr_architect/client/contractor) · `company_name` · `phone` · `status` (active/inactive/suspended) · `is_active (bool)`

### organization_settings
`id` · `org_name` · `org_logo_url` · `default_currency` (default INR) · `address` · `phone` · `email`
Single-row table. Created during first-run setup.

---

## Projects

### projects
`id` · `project_code` (auto `PROJ-YYYY-NNN`) · `project_name` · `description` · `location` · `project_type` (residential/commercial/industrial/institutional/mixed_use/other) · `status` (draft/active/on_hold/completed/cancelled/archived) · `sr_architect_id (FK profiles)` · `client_id (FK profiles, nullable)` · `client_email` · `client_name` · `budget_estimate` · `start_date` · `end_date` · `created_by`
RLS: Sr. sees own; Jr. via `project_team`; client via `client_id`; admin all.

### project_team
`id` · `project_id` · `user_id` · `role_in_project` (sr_architect/jr_architect) · `assigned_by` · `assigned_date` · `status` (active/removed)
Jr. Architect sees a project only if a row here matches their `user_id` with `status = active`.

---

## Material library

### material_library
`id` · `item_code` (auto `LIB-CAT-NNN`) · `item_name` · `description` · `category` (Civil/Electrical/Interior/Plumbing/HVAC/Fire Safety/Finishing/Landscaping) · `sub_category` · `unit` · `default_rate` · `gst_percent` (0/5/9/12/18/28) · `boq_type` · `is_active`
Reference only — copied into BOQ items on import, then independent.

---

## BOQ core

### boqs
`id` · `project_id` · `boq_number` (auto `BOQ-YYYY-NNN`) · `boq_title` · `boq_type` (civil/electrical/plumbing/interior/hvac/fire_safety/finishing/landscaping/other) · `boq_mode` (detailed/lump_sum/schedule_of_rates, default: detailed) · `description` · `version` (int, default 1) · `status` (draft/pending_sr_review/revision_required/sr_approved/client_review/client_revision/client_approved) · `created_by` · `reviewed_by` · `client_email` · `client_name` · `dispatch_date` · `client_revision_note` · `revision_count` · `total_amount` · `total_gst` · `grand_total` · `terms_conditions` · `validity_days` · `notes`

### boq_sections
`id` · `boq_id` · `section_type` (Civil/Electrical/Plumbing/Interior/HVAC/Fire Safety/Finishing/Landscaping/Other) · `section_name` · `section_order` (int, default 0) · `section_total`
`section_type` determines the calculation path (interior uses L×W; others use qty×rate).

### boq_items
`id` · `boq_id` · `section_id` · `library_item_id (nullable)` · `item_code` · `item_name` · `short_description` · `detailed_description` · `unit` · `quantity` · `architect_rate` · `gst_percent` · `length (nullable)` · `width (nullable)` · `amount (generated)` · `gst_amount (generated)` · `total_with_gst (generated)` · `sort_order` · `remarks`

Two description levels:
- `short_description` — one-line default shown in tables and contractor view.
- `detailed_description` — optional material spec (dimensions, colour, size, finish, grade), shown on expand and in detailed exports.

---

## Versioning & approval

### boq_versions
`id` · `boq_id` · `version_number` · `snapshot_data (JSONB)` · `created_by` · `notes` · `created_at`
Written on submit, resubmit, and client_approved. Read-only once created.

### approval_history
`id` · `boq_id` · `action` (created/submitted/sr_approved/sr_rejected/dispatched/client_approved/client_revision/resubmitted) · `performed_by` · `performed_by_name` · `notes` · `version_number` · `from_status` · `to_status` · `created_at`
Every status transition and BOQ creation creates a record. Drives the timeline in the approval panel.

### boq_item_remarks
`id` · `boq_id` · `boq_item_id` · `client_email` · `remark_text` · `is_resolved` · `created_at`

### boq_audit_log
`id` · `boq_id` · `boq_item_id` · `field` · `old_value` · `new_value` · `changed_by` · `created_at`
Trigger on `boq_items` UPDATE for `architect_rate`, `quantity`, `gst_percent`.

### client_revision_requests
`id` · `boq_id` · `requested_by` · `requested_by_name` · `revision_notes` · `status` (pending/resolved) · `version_number` · `created_at`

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
Only writable when `tender.status = published AND NOW() < submission_deadline`.

---

## Activity & notifications

### activity_log
`id` · `action` · `entity_type` · `entity_id` · `performed_by` · `performed_by_name` · `details` · `project_id` · `created_at`
Records: project_created, project_status_changed, team_member_added/removed, user_created, boq_created, boq_status_changed, tender_created, bid_submitted, system_setup.

### notifications
`id` · `recipient_id` · `title` · `message` · `type` (info/assignment/removal/project_update/system) · `is_read` · `link` · `project_id` · `reference_id` · `reference_type` · `email_sent` · `created_at`

---

## Required views

### boq_items_visible
Full fields for admin/sr_architect/jr_architect/client. Contractor sees ONLY `item_name, short_description, unit, quantity`.

### vendor_bid_items_visible
`quoted_rate = NULL` for jr_architect. Contractor sees only own bid rows.

---

## Auto-generated identifiers

| Entity | Format | Example |
|--------|--------|---------|
| Project | PROJ-YYYY-NNN | PROJ-2026-001 |
| Library item | LIB-CAT-NNN | LIB-CIVIL-001 |
| BOQ | BOQ-YYYY-NNN | BOQ-2026-001 |
| Tender | TND-YYYY-NNN | TND-2026-001 |
