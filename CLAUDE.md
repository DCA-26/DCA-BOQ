# CLAUDE.md — DCA Construction ERP (BOQ & Tender Management)

> Single source of truth for Claude Code. Read fully before writing any code.
> Re-read the relevant section before touching any module.

---

## 1. WHAT WE ARE BUILDING

A multi-tenant Construction ERP for **Design Consultant Architect (DCA)**.

Core flow:
```
First-run setup → Project created → BOQ created by Jr. Architect
→ Sr. Architect reviews/approves → Dispatches to client
→ Client approves → Tender raised → Contractors bid (blind)
→ Negotiation → Comparison Matrix → Award L1
```

The product makes BOQ creation and tender management **smooth, clean, and fast** for architects.

---

## 2. TECH STACK (do not deviate)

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
| `admin` | Global | Everything. **Adds/manages ALL users in the system.** Manage org settings. Audit log. Full bypass of all restrictions. |
| `sr_architect` | Own projects | Create projects, **manage team at project level** (add/remove Jr. Architects), edit BOQ rates, review & approve BOQ, dispatch to client, create tender, handle negotiation, view comparison matrix, award L1. |
| `jr_architect` | Assigned projects only | Create/edit BOQ, add sections & items, import from library, submit BOQ, resubmit after revision, create tender (after approved), view own BOQs. **Always sees rates** (own work). |
| `client` | Own BOQs only (email-matched) | View dispatched BOQ, approve, request revision with per-item remarks. Google Auth only. Sees only BOQs tab on project. |
| `contractor` | Invited tenders only | View tender (item/unit/qty only — NO rates/totals), submit blind bid, request rate negotiation. Dashboard only + notifications. |

### USER MANAGEMENT — TWO LEVELS (critical)
1. **System-level (Admin only):** Admin creates user accounts of any role, sets `is_active`, deactivates users. This is the ONLY place new accounts are born.
2. **Project-level (Sr. Architect):** Sr. Architect assigns EXISTING users (Jr. Architects) to their projects via `project_team`. They do NOT create accounts.

---

## 4. FIRST-RUN SETUP (from Base44)

On first launch, if no `organization_settings` record AND no `profiles` record exists for the current auth user, show a **setup wizard**:

- **Step 1:** Organization name (required)
- **Step 2:** Admin profile — name (required), phone (optional), company_name (optional)
- On "Complete Setup": creates `organization_settings` (org_name, default_currency: INR), creates admin `profiles` record, logs activity.
- If org exists but no profile for current user → show "Access Pending" screen (user must be added by Admin).

---

## 5. NON-NEGOTIABLE SECURITY RULES

> Violating any of these is a build-blocking bug.

1. **RLS is ON for every table.** No exceptions.
2. **Contractors NEVER see** `architect_rate`, `amount`, `gst_amount`, `section_total`, `grand_total`, or any other contractor's bid. Enforce via DB views, not frontend.
3. **Comparison Matrix** is visible to `sr_architect` and `admin` ONLY.
4. **Jr. Architect access** is gated through `project_team` join.
5. **Client access** is gated by `project.client_email` matching their authenticated email.
6. Field filtering happens at the **API/DB-view response level**. Hidden fields absent from payload entirely.
7. Every server action re-checks the caller's role server-side.

---

## 6. DATABASE SCHEMA (canonical — final)

### Identity & org
- `profiles`: `id (FK auth.users) | full_name | email | role (admin/sr_architect/jr_architect/client/contractor) | company_name | phone | status (active/inactive/suspended) | is_active`
- `organization_settings`: `id | org_name | org_logo_url | default_currency (INR) | address | phone | email`

### Projects
- `projects`: `id | project_code (PROJ-YYYY-NNN) | project_name | description | location | project_type (residential/commercial/industrial/institutional/mixed_use/other) | status (draft/active/on_hold/completed/cancelled/archived) | sr_architect_id | client_id | client_email | client_name | budget_estimate | start_date | end_date | created_by`
- `project_team`: `id | project_id | user_id | role_in_project (sr_architect/jr_architect) | assigned_by | assigned_date | status (active/removed)`

### Library
- `material_library`: `id | item_code (LIB-CAT-NNN) | item_name | description | category (Civil/Electrical/Interior/Plumbing/HVAC/Fire Safety/Finishing/Landscaping) | sub_category | unit | default_rate | gst_percent (0/5/9/12/18/28) | boq_type | is_active`

### BOQ core
- `boqs`: `id | project_id | boq_number (BOQ-YYYY-NNN) | boq_title | boq_type (civil/electrical/plumbing/interior/hvac/fire_safety/finishing/landscaping/other) | boq_mode (detailed/lump_sum/schedule_of_rates) | description | version (int, default 1) | status (draft/pending_sr_review/revision_required/sr_approved/client_review/client_revision/client_approved) | created_by | reviewed_by | client_email | client_name | dispatch_date | client_revision_note | revision_count | total_amount | total_gst | grand_total | terms_conditions | validity_days | notes`
- `boq_sections`: `id | boq_id | section_type (Civil/Electrical/Plumbing/Interior/HVAC/Fire Safety/Finishing/Landscaping/Other) | section_name | section_order (int) | section_total`
- `boq_items`: `id | boq_id | section_id | library_item_id (nullable) | item_code | item_name | short_description | detailed_description | unit | quantity | architect_rate | gst_percent | length (nullable) | width (nullable) | amount (generated) | gst_amount (generated) | total_with_gst (generated) | sort_order | remarks`

### Versioning & approval
- `boq_versions`: `id | boq_id | version_number | snapshot_data (JSONB) | created_by | notes | created_at`
- `approval_history`: `id | boq_id | action (created/submitted/sr_approved/sr_rejected/dispatched/client_approved/client_revision/resubmitted) | performed_by | performed_by_name | notes | version_number | from_status | to_status | created_at`
- `boq_item_remarks`: `id | boq_id | boq_item_id | client_email | remark_text | is_resolved | created_at`
- `boq_audit_log`: `id | boq_id | boq_item_id | field | old_value | new_value | changed_by | created_at`
- `client_revision_requests`: `id | boq_id | requested_by | requested_by_name | revision_notes | status (pending/resolved) | version_number | created_at`

### Aggregator
- `boq_aggregations`: `id | project_id | aggregation_name | created_by | created_at`
- `boq_aggregation_items`: `id | aggregation_id | boq_id | included (boolean)`

### Tender & bids
- `tenders`: `id | boq_id | project_id | tender_number (TND-YYYY-NNN) | title | description | status (draft/published/under_evaluation/awarded/cancelled) | created_by | submission_deadline | site_visit_required | bid_bond_required | bid_bond_amount | terms_conditions`
- `tender_invitations`: `id | tender_id | contractor_id | invited_by | invited_at | email_sent_at | status (invited/viewed/bid_submitted/declined) | viewed_at`
- `vendor_bids`: `id | tender_id | contractor_id | status (draft/submitted/withdrawn) | total_quoted_amount | remarks | submitted_at`
- `vendor_bid_items`: `id | bid_id | boq_item_id | quoted_rate | quoted_amount (generated) | remarks`

### Negotiation
- `boq_amendments`: `id | boq_id | tender_id | requested_by (contractor_id) | boq_item_id | original_rate | proposed_rate | justification | status (pending/accepted/declined) | sr_response_note | created_at | resolved_at`

### Activity & notifications
- `activity_log`: `id | action | entity_type | entity_id | performed_by | performed_by_name | details | project_id | created_at`
- `notifications`: `id | recipient_id | title | message | type (info/assignment/removal/project_update/system) | is_read | link | project_id | reference_id | reference_type | email_sent | created_at`

### Required DB views
- `boq_items_visible` — full fields for admin/sr_architect/jr_architect/client; contractor returns ONLY `item_name, unit, quantity, short_description`.
- `vendor_bid_items_visible` — `quoted_rate = NULL` for jr_architect; contractor sees only own bid rows.

---

## 7. ENUMS (complete lists)

**BOQ types (9):** civil, electrical, plumbing, interior, hvac, fire_safety, finishing, landscaping, other

**BOQ modes (3):** detailed, lump_sum, schedule_of_rates

**BOQ statuses (7):** draft, pending_sr_review, revision_required, sr_approved, client_review, client_revision, client_approved

**Project types (6):** residential, commercial, industrial, institutional, mixed_use, other

**Project statuses (6):** draft, active, on_hold, completed, cancelled, archived

**GST slabs (6):** 0, 5, 9, 12, 18, 28

**Units (18):** SqFt, SqM, Cum, RFt, RMt, Nos, Kg, MT, Bag, Ltr, Set, Pair, LS (Lump Sum), Job, Trip, Day, Hour, Box

**Activity actions:** project_created, project_status_changed, team_member_added, team_member_removed, user_created, boq_created, boq_status_changed, tender_created, bid_submitted, system_setup

---

## 8. CALCULATION ENGINE

Triggers: `ON_CREATE_ITEM`, `ON_UPDATE_ITEM`, `ON_DELETE_ITEM`.

```
Standard item (Civil/Electrical/Plumbing/etc):
  amount = quantity × architect_rate

Interior-type item (has length & width):
  area = length × width
  amount = area × architect_rate

Common:
  gst_amount     = amount × gst_percent / 100
  total_with_gst = amount + gst_amount

section_total = SUM(total_with_gst) WHERE section_id = current
grand_total   = SUM(section_total)  WHERE boq_id    = current

BOQ totals:
  total_amount = SUM(amount) all items
  total_gst    = SUM(gst_amount) all items
  grand_total  = SUM(total_with_gst) all items

Bid:
  quoted_amount = quoted_rate × quantity
```

Calc path determined by `section_type` and presence of length/width.
Generated columns are the DB source of truth. Client-side math is preview only.
Money stored as numeric(14,2) — never float.

---

## 9. BOQ STATE MACHINE (7 states — final)

```
draft ──(Jr submit)──> pending_sr_review ──(Sr approve)──> sr_approved ──(Sr dispatch)──> client_review
  ^                          │                                                               │
  │                          │ (Sr reject)                                                   │
  └── revision_required <────┘                                                               │
  ^                                                                                          │
  │ (Jr resubmit)                                                                            │
  │                           client_revision <───(client requests revision)─────────────────┤
  │ (Jr resubmit)                                                                            │
  └──────────────────────────────────────────────────────────────────────────────────────────┘
                                                                                             │
                                               client_approved <──(client approves)──────────┘
```

Transition ownership:
- `jr_architect`: draft → pending_sr_review (submit), revision_required/client_revision → pending_sr_review (resubmit)
- `sr_architect`: pending_sr_review → sr_approved (approve), pending_sr_review → revision_required (reject with comment), sr_approved → client_review (dispatch, requires client email)
- `client`: client_review → client_approved (approve), client_review → client_revision (request revision with remarks)
- After `client_approved`: BOQ is **immutable**. "Raise Tender" unlocks.

### Key difference from old spec:
`sr_approved` is now an explicit intermediate state. Sr. approves internally, THEN dispatches to client as a separate action. This gives Sr. a chance to enter client email and final-review before dispatch.

### Version snapshot rule
Snapshots written to `boq_versions` on: submit (draft→pending_sr_review), resubmit, and client_approved. Each increments `version_number`. `approval_history` records every transition with actor, notes, from/to status.

### Amendment rule (negotiation, during tender)
Amendments are surgical single-item rate changes during the bid window. Written to `boq_amendments`, update `boq_items.architect_rate`. NOT a version. Only when `tender.status = published AND NOW() < submission_deadline`.

---

## 10. EMAIL TRIGGERS (6 + award)

| Trigger | To | Subject |
|---|---|---|
| BOQ dispatched to client | client_email | `[Action Required] BOQ Review — {project} \| {boq_number}` |
| Client approves BOQ | sr_architect + team | `BOQ Approved — {boq_number}` |
| Client requests revision | sr_architect | `Revision Requested — {boq_number}` |
| Tender invitation | each contractor | `You are Invited to Bid — {tender_number}` |
| Bid submitted | contractor | `Bid Submitted — {tender_number}` |
| 24h deadline reminder | non-bidders | `Reminder: Bid Deadline Tomorrow — {tender_number}` |

Plus award: LOI + rates PDF to L1; "tender closed" to others.
Sender: `noreply@dcaarchitects.com` · Name: `Design Consultant Architect (DCA)`
Failed sends: retry 3×, alert Admin on final failure.

---

## 11. UI STRUCTURE (merged)

### Sidebar (role-filtered)
| Item | Admin | Sr | Jr | Client | Contractor |
|---|---|---|---|---|---|
| Dashboard | ✅ | ✅ | ✅ | portal | ✅ |
| Projects | ✅ | ✅ | ✅ | ✅ (own) | ❌ |
| BOQs | ✅ "All BOQs" | ✅ "BOQ Reviews" | ✅ "My BOQs" | ❌ | ❌ |
| BOQ Library | ✅ | ✅ | view | ❌ | ❌ |
| Tenders | ✅ | ✅ | ✅ | ❌ | ✅ |
| BOQ Aggregator | ✅ | ✅ | ✅ | ❌ | ❌ |
| Team | ✅ | ❌ | ❌ | ❌ | ❌ |
| Activity | ✅ | ❌ | ❌ | ❌ | ❌ |
| Notifications | ✅ | ✅ | ✅ | ✅ | ✅ |
| Settings | ✅ | ❌ | ❌ | ❌ | ❌ |

### Dashboards
- **Admin:** project stats, BOQ status pie chart, user count, recent activity feed.
- **Sr. Architect:** BOQs pending review (action cards with "X BOQs awaiting review" banner), tenders awaiting evaluation.
- **Jr. Architect:** task cards — Drafts (N) / Revision Required (N) / Tenders Published (N).
- **Client:** clean portal — project list (own only), BOQs tab auto-selected, Approve / Request Revision, no internal chrome.
- **Contractor:** invited tenders with deadline countdowns, bid status per tender, notifications. No projects visible.

### Key screens (from Base44 + enhancements)
- **Setup wizard** (first-run only)
- **Project detail** with tabs: Overview / Team / BOQs (clients see BOQs only)
// **Team management** — Admin global + Sr. Architect inline on project
- **BOQ editor** — spreadsheet-like, sections with items, library picker modal, approval panel (right column at xl breakpoint), live calc, autosave 30s, drag reorder
- **BOQ section block** — collapsible, table with: item name, description, unit, qty, rate, GST%, amount, GST, total, delete; "Add Item" and "From Library" buttons
- **Approval panel** — status badge + version, notes textarea, role-based action buttons, approval history timeline
- **Create BOQ dialog** — title (required), boq_type (9 types, required), boq_mode (3 modes, default: detailed)
- **Create Project dialog** — name, type (6 types), start date, location, client (from active clients)
- **Client portal** — read-only BOQ with approve/revision, per-item remarks
- **Contractor bid form** — mobile-first, item/unit/qty + rate input + live amount
- **Comparison matrix** — Sr./Admin only, color-coded, L1 highlight
- **BOQ aggregator** — multi-select + live totals + export
- **Activity log** — Admin only, color-coded action icons
- **Settings** — Admin only, org name, currency, contact details

---

## 12. COMPARISON MATRIX COLOR LOGIC

```
deviation% = (contractor_rate − architect_rate) / architect_rate × 100
green   : |deviation| ≤ 5%
red     : deviation > +5%   (over budget)
orange  : deviation < −5%   (suspiciously low)
L1      : lowest grand total → entire column gold + "L1" badge
tie     : equal lowest → flag both, require manual Sr. selection
```

---

## 13. SEED DATA

Users: `admin@dca.com` (Admin), `sr.mehta@dca.com` (Sr — Rajiv Mehta), `jr.sharma@dca.com` (Jr — Priya Sharma), `client@sureshbuilders.com` (Client — Suresh Builders), `contractor1@patelconstruct.com`, `contractor2@kumarassoc.com`, `contractor3@sharmainfra.com`.

Organization: "Design Consultant Architect (DCA)", currency INR.
Material library: ≥30 items across all categories.
Demo project: "Residency Block A — Pune" with 3 BOQs (Foundation, Electrical, Interior) — all client_approved. 1 saved aggregation, 1 published tender with 2 submitted bids + 1 pending.

---

## 14. CODE CONVENTIONS

- TypeScript everywhere. No `any` unless unavoidable + commented.
- Server Components by default; client components only for interactivity.
- Money: numeric(14,2), never float. Indian grouping at display only.
- Generated columns are truth; client math is preview only.
- All mutations go through server actions with server-side permission checks.
- RLS policy per table in the same migration.
- Validation: Zod schemas shared client + server.
- Naming: tables snake_case, TS vars camelCase, components PascalCase.
- Errors: friendly, specific, user-facing. Never leak SQL/stack traces.

---

## 15. BUILD ORDER

1. DB migrations + RLS + views + generated columns + seed data
2. Auth (Google OAuth + email/password) + role routing + route guards
3. **First-run setup wizard** (org settings + admin profile creation)
4. **Admin user management** (create/deactivate users, all roles)
5. Material Library CRUD
6. Project CRUD + Sr. Architect project-level team management
7. BOQ Editor (sections, items, library import, live calc, autosave, drag reorder)
8. BOQ workflow state machine (7 states) + version snapshots + approval history + audit log
9. Client portal (view, approve, request revision with per-item remarks)
10. BOQ Aggregator (multi-select + live totals + PDF/Excel export)
11. Tender creation + contractor invites + publish + reminder cron
12. Contractor bid form (mobile-first, blind, draft→submit lock)
13. Negotiation loop (boq_amendments, Sr accept/decline, bid recalc)
14. Comparison Matrix (Sr/Admin) + color logic + L1 + PDF/Excel export
15. Award L1 (atomic: status + LOI PDF + emails)
16. Role-specific dashboards + activity log
17. Notifications (in-app badge + email) + version history viewer
18. Settings page (Admin: org name, currency, contact)
19. End-to-end test all 5 role flows

---

## 16. GOLDEN RULES

- RLS on every table. Masking via views. No financial leak to contractors. Ever.
- Generated columns are truth; client math is preview only.
- Server re-checks every permission; never trust client role.
- Friendly, specific error messages.
- Architect speed is the product. If a flow takes more clicks than it should, flag it.
- The 7-state BOQ machine is sacred — don't skip `sr_approved`.