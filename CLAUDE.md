# CLAUDE.md — DCA Construction ERP (BOQ & Tender Management)

> This file is the single source of truth for Claude Code while building and maintaining this project.
> Read it fully before writing any code. Re-read the relevant section before touching any module.

---

## 1. WHAT WE ARE BUILDING

A multi-tenant Construction ERP for **Design Consultant Architect (DCA)**.

Core flow:
```
Project created → BOQ created by Jr. Architect → Sr. Architect reviews/approves
→ Client approves → Tender raised → Contractors bid (blind) → Negotiation
→ Comparison Matrix → Award L1
```

The product makes BOQ creation and tender management **smooth, clean, and fast** for architects. Every UI and API decision is judged against that goal.

---

## 2. TECH STACK (do not deviate without being asked)

- **Framework:** Next.js 14 (App Router)
- **Styling:** Tailwind CSS + Shadcn/UI
- **Backend:** Supabase (Auth + Postgres + RLS + Edge Functions + Storage)
- **Auth:** Supabase Auth — Google OAuth (clients) + email/password (internal + contractors)
- **Email:** Supabase Edge Function + transactional email provider
- **PDF/Excel export:** server-side generation (Edge Function or API route)
- **UI:** Mobile-first, responsive to desktop
- **Currency:** Indian format `₹ XX,XX,XXX`
- **Dates:** `DD MMM YYYY`

---

## 3. THE FIVE ROLES (stored in `profiles.role`)

| Role | Scope | Can do |
|------|-------|--------|
| `admin` | Global | Everything. **Adds/manages ALL users in the system.** Audit log. |
| `sr_architect` | Own projects | Create projects, **manage team at project level** (add/remove Jr. Architects), edit BOQ rates, review & approve BOQ, dispatch to client, create tender, handle negotiation, view comparison matrix, award L1. |
| `jr_architect` | Assigned projects only | Create/edit BOQ, add sections & items, import from library, submit BOQ, create tender (after finalized), view own BOQs. **Always sees rates** (own work). |
| `client` | Own BOQs only (email-matched) | View dispatched BOQ, approve, request revision with per-item remarks. Google Auth only. |
| `contractor` | Invited tenders only | View tender (item/unit/qty only — NO rates/totals), submit blind bid, request rate negotiation. |

### USER MANAGEMENT — TWO LEVELS (critical)
1. **System-level (Admin only):** Admin creates user accounts of any role, sets `is_active`, deactivates users. This is the ONLY place new accounts are born.
2. **Project-level (Sr. Architect):** Sr. Architect assigns EXISTING users (Jr. Architects) to their projects via `project_team`. They do NOT create accounts — they only assign people Admin already created.

---

## 4. NON-NEGOTIABLE SECURITY RULES

> Violating any of these is a build-blocking bug.

1. **RLS is ON for every table.** No exceptions. Frontend guards are convenience only — never the security boundary.
2. **Contractors NEVER see** `architect_rate`, `amount`, `gst_value`, `section_total`, `grand_total`, or any other contractor's bid. Enforce via DB views, not frontend hiding.
3. **`vendor_bid_items`**: a contractor sees only their own `quoted_rate`. Other contractors' rates are invisible at the DB layer.
4. **Comparison Matrix** is visible to `sr_architect` and `admin` ONLY.
5. **Jr. Architect access** is gated through `project_team` join — they see only projects where their `user_id` exists there.
6. **Client access** is gated by `project.client_email` matching their authenticated email.
7. Field filtering happens at the **API/DB-view response level**. If a field must be hidden, it must not be in the payload at all.

---

## 5. DATABASE SCHEMA (canonical)

### Identity & projects
- `profiles`: `id (FK auth.users) | full_name | email | role | company_name | phone | is_active`
- `projects`: `id | project_code (PROJ-YYYY-NNN) | name | description | location | type | status (active/on_hold/completed/archived) | sr_architect_id | client_email | client_name | budget_estimate | start_date | end_date`
- `project_team`: `id | project_id | user_id | role_in_project | assigned_by`

### Library
- `material_library`: `id | item_code (LIB-CAT-NNN) | item_name | category | sub_category | unit | standard_rate | gst_percent (0/5/9/12/18/28) | description | is_active`

### BOQ core
- `boqs`: `id | project_id | boq_number (BOQ-YYYY-NNN) | title | description | status (draft/internal_review/client_dispatched/revision_required/finalized) | created_by | reviewed_by | client_email | client_name | dispatch_date | client_revision_note | revision_count | subtotal | total_gst | grand_total | terms_conditions | validity_days`
- `boq_sections`: `id | boq_id | section_type (Civil/Electrical/Plumbing/Interior/HVAC/Fire Safety/Finishing/Landscaping/Other) | section_name | display_order | section_total`
- `boq_items`: `id | boq_id | section_id | library_item_id (nullable) | item_code | item_name | unit | quantity | architect_rate | gst_percent | length (nullable) | width (nullable) | short_description | detailed_description | amount (generated) | gst_amount (generated) | total_with_gst (generated) | display_order | remarks`

### Versioning & audit (frozen snapshots)
- `boq_versions`: `id | boq_id | version_number | snapshot (JSONB full denormalized BOQ) | status_at_snapshot | triggered_by | created_at`
- `boq_revision_notes`: `id | boq_id | version_number | note_text | created_by | created_at`
- `boq_item_remarks`: `id | boq_id | boq_item_id | client_email | remark_text | is_resolved | created_at`
- `boq_audit_log`: `id | boq_id | boq_item_id | field | old_value | new_value | changed_by | created_at`

### Aggregator
- `boq_aggregations`: `id | project_id | aggregation_name | created_by | created_at`
- `boq_aggregation_items`: `id | aggregation_id | boq_id | included (boolean)`

### Tender & bids
- `tenders`: `id | boq_id | project_id | tender_number (TND-YYYY-NNN) | title | description | status (draft/published/under_evaluation/awarded/cancelled) | created_by | submission_deadline | site_visit_required | bid_bond_required | bid_bond_amount | terms_conditions`
- `tender_invitations`: `id | tender_id | contractor_id | invited_by | invited_at | email_sent_at | status (invited/viewed/bid_submitted/declined) | viewed_at`
- `vendor_bids`: `id | tender_id | contractor_id | status (draft/submitted/withdrawn) | total_quoted_amount | remarks | submitted_at`
- `vendor_bid_items`: `id | bid_id | boq_item_id | quoted_rate | quoted_amount (generated) | remarks`

### Negotiation (line-item, NOT a version)
- `boq_amendments`: `id | boq_id | tender_id | requested_by (contractor_id) | boq_item_id | original_rate | proposed_rate | justification | status (pending/accepted/declined) | sr_response_note | created_at | resolved_at`

### Notifications
- `notifications`: `id | user_id | type | title | message | reference_id | reference_type | is_read | email_sent | created_at`

### Required DB views (RLS-enforced masking)
- `boq_items_visible` — full fields for admin/sr_architect/jr_architect/client; for contractor returns ONLY `item_name, unit, quantity`.
- `vendor_bid_items_visible` — `quoted_rate = NULL` for jr_architect; contractor sees only their own bid's rows.

---

## 6. CALCULATION ENGINE (exact formulas)

Triggers: `ON_CREATE_ITEM`, `ON_UPDATE_ITEM`, `ON_DELETE_ITEM`.

```
standard item (Civil/Electrical/Plumbing/etc):  amount = quantity * rate
interior-type item (has length & width):         area = length * width
                                                  amount = area * rate
common:                 gst_amount = amount * gst_percent / 100
                        total_with_gst = amount + gst_amount
section_total = SUM(total_with_gst) WHERE section_id = current
grand_total   = SUM(section_total) WHERE boq_id = current
bid amount:   quoted_amount = quoted_rate * quantity
```

The calculation path is determined by `section_type` (and presence of length/width): Interior-type sections use the area formula; all other types use quantity × rate.

`amount`, `gst_amount`, `total_with_gst` are **generated columns** — computed in DB, never trusted from client.

---

## 7. STATE MACHINES

### BOQ status
```
draft → internal_review → client_dispatched → finalized
  ↑            │                  │
  └─ (Sr rejects, revision_count++, new version)
               │                  │
               └──────────────────┴─ (client requests revision → Sr re-dispatches)
```
- Only `jr_architect`: `draft → internal_review`
- Only `sr_architect`: `internal_review → client_dispatched`, and reject `internal_review → draft`
- Only `client` (email-matched): `client_dispatched → finalized` OR request revision
- Once `finalized`: BOQ is **immutable**. "Raise Tender" unlocks.

### Version snapshot rule
A frozen JSONB snapshot is written to `boq_versions` on EVERY transition INTO `internal_review` (submit) and on `finalized`. First submit = v1, each rejection cycle increments. Previous versions are read-only forever.

### Amendment rule (negotiation)
Amendments are surgical single-item rate changes during the bid window. They write to `boq_amendments` and update `boq_items.architect_rate` — they do NOT create a new `boq_versions` row. Only allowed when `tender.status = published AND NOW() < submission_deadline`.

---

## 8. EMAIL TRIGGERS (6, via Edge Function)

| Trigger | To | Subject |
|---|---|---|
| BOQ dispatched to client | client_email | `[Action Required] BOQ Review — {project} \| {boq_number}` |
| Client approves BOQ | sr_architect + team | `BOQ Approved — {boq_number}` |
| Client requests revision | sr_architect | `Revision Requested — {boq_number}` |
| Tender invitation | each contractor | `You are Invited to Bid — {tender_number}` |
| Bid submitted | contractor | `Bid Submitted — {tender_number}` |
| 24h deadline reminder | non-bidders | `Reminder: Bid Deadline Tomorrow — {tender_number}` |

Plus award emails: LOI + rates PDF to L1; "tender closed" to others.

- Sender: `noreply@dcaarchitects.com` · Name: `Design Consultant Architect (DCA)`
- All links deep-link to the correct authenticated page.
- Failed sends: set `email_sent = false`, retry 3× (15 min apart), alert Admin on final failure.

---

## 9. UI STRUCTURE

Sidebar (each role sees only its items):
`Dashboard | Projects | All BOQs | BOQ Library | My Tasks (Jr) | Tenders | BOQ Aggregator | Team | Activity | Users (Admin) | Notifications | Settings`

Dashboards:
- **Admin:** project stats, BOQ status pie chart, user count, recent activity, user management entry.
- **Sr. Architect:** BOQs pending review (action cards), tenders awaiting evaluation.
- **Jr. Architect:** task cards — Drafts (N) / Revision Required (N) / Tenders Published (N).
- **Client:** clean portal — view BOQ, Approve / Request Revision, no internal chrome.
- **Contractor:** invited tenders with deadline countdowns, bid status per tender.

Exports branded: header `Design Consultant Architect (DCA)`.

---

## 10. CODE CONVENTIONS

- **TypeScript everywhere.** No `any` unless unavoidable + commented.
- **Server Components by default**; client components only when interactivity requires it.
- **Money:** store as integer paise OR numeric(14,2) — be consistent; never float. Format with an Indian-grouping helper at display time only.
- **Never compute totals on the client** for storage — generated columns / DB are the source of truth. Client may compute for live preview only.
- **All mutations** go through API routes / server actions that re-check permissions server-side — never trust the client's claimed role.
- **RLS policy per table** lives in `/supabase/migrations`. Every new table ships with its policy in the same migration.
- **Validation:** Zod schemas shared between client and server.
- **Naming:** tables snake_case, TS vars camelCase, components PascalCase.
- **Errors:** user-facing messages are friendly and specific (see flow spec); never leak SQL or stack traces.

---

## 11. BUILD ORDER (follow this sequence)

1. DB migrations + RLS policies + seed data (all tables, both masking views)
2. Auth (Google OAuth + email/password) + role-based routing + route guards
3. **Admin user management** (create/deactivate users, all roles)
4. Material Library CRUD (Admin/Sr add+edit, soft-delete on reference)
5. Project CRUD + Sr. Architect project-level team management
6. BOQ Editor (most complex — build standalone first: sections, items, library import, live calc, autosave 30s)
7. BOQ workflow state machine + version snapshots + audit log + email triggers
8. Client portal (view, approve, request revision with per-item remarks)
9. BOQ Aggregator (multi-select + live totals + PDF/Excel export)
10. Tender creation + contractor invites + publish + reminder cron
11. Contractor bid form (mobile-first, blind, draft→submit lock)
12. Negotiation loop (`boq_amendments`, Sr accept/decline, bid recalc)
13. Comparison Matrix (Sr/Admin only) + color logic + L1 + PDF/Excel export
14. Award L1 (atomic txn: status + LOI PDF + emails)
15. Role-specific dashboards
16. Notifications (in-app badge + email) + version history viewer
17. End-to-end test all 5 role flows (positive + negative cases from flow spec)

---

## 12. COMPARISON MATRIX COLOR LOGIC

```
deviation% = (contractor_rate - architect_rate) / architect_rate * 100
green   : within ±5%
red     : > +5%  (over budget)
orange  : < -5%  (suspiciously low)
L1      : lowest grand total → entire column gold-highlighted + "L1" badge
tie     : equal lowest totals → flag both "L1 (Tie)", require manual Sr selection
```

---

## 13. SEED DATA (first migration)

Users: `admin@dca.com` (Admin), `sr.mehta@dca.com` (Sr — Rajiv Mehta), `jr.sharma@dca.com` (Jr — Priya Sharma), `client@sureshbuilders.com` (Client), `contractor1@patelconstruct.com`, `contractor2@kumarassoc.com`, `contractor3@sharmainfra.com`.

Material library: ≥30 items across Civil / Electrical / Interior / Plumbing categories (rates + GST as per provided list).

Demo project: "Residency Block A — Pune" with 3 finalized BOQs (Foundation, Electrical, Interior), 1 saved aggregation ("All Phase 1 BOQs"), 1 published tender with 2 submitted bids + 1 pending → matrix demo-ready.

---

## 14. GOLDEN RULES (re-read before every PR)

- RLS on every table. Masking via views. No financial leak to contractors. Ever.
- Generated columns are truth; client math is preview only.
- Server re-checks every permission; never trust client role.
- Friendly, specific error messages — match the documented negative-case copy.
- Architect speed is the product. If a flow takes more clicks than it should, flag it.
