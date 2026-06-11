# SRS — DCA Construction ERP (Final)

**Software Requirements Specification** · Version 2.0

---

## 1. Introduction

### 1.1 Purpose
Functional and non-functional requirements for the DCA Construction ERP.

### 1.2 Stack
Next.js 14, TypeScript, Tailwind + Shadcn/UI, Supabase, Zod.

---

## 2. Functional requirements

### FR-1 First-run setup & auth
- FR-1.1 First-run wizard creates organization_settings + admin profile.
- FR-1.2 "Access Pending" screen when org exists but no profile for current user.
- FR-1.3 Google OAuth for clients; email/password for internal + contractors.
- FR-1.4 Route each role to its dashboard; deny deactivated users.

### FR-2 User management
- FR-2.1 Admin creates/deactivates users of any role (system level).
- FR-2.2 Sr. Architect assigns existing Jr. Architects to own projects (project level).
- FR-2.3 Prevent duplicate emails, prevent assigning clients/contractors to teams.

### FR-3 Projects
- FR-3.1 Admin/Sr. create projects with auto code, 6 types, 6 statuses.
- FR-3.2 Sr. auto-added to project_team on creation.
- FR-3.3 Status changes logged to activity_log.
- FR-3.4 Block archiving with open tenders.

### FR-4 Material library
- FR-4.1 Admin/Sr. create/edit items; 8 categories; GST 0/5/9/12/18/28.
- FR-4.2 Library independence after BOQ import.
- FR-4.3 Soft-delete referenced items.

### FR-5 BOQ creation & editing
- FR-5.1 Create BOQ with boq_type (9) and boq_mode (3); auto number.
- FR-5.2 Sections with section_type (9) determining calc path.
- FR-5.3 Items with short_description + detailed_description.
- FR-5.4 Manual entry + library import (multi-select, category pills).
- FR-5.5 Calc engine: standard (qty×rate), interior (L×W×rate), GST, totals.
- FR-5.6 Autosave 30s, drag reorder, inline editing.
- FR-5.7 At least 1 section with 1 item before submit.

### FR-6 BOQ workflow (7 states)
- FR-6.1 draft → pending_sr_review → sr_approved → client_review → client_approved.
- FR-6.2 revision_required (Sr rejects) and client_revision (client requests changes).
- FR-6.3 sr_approved is explicit intermediate before dispatch.
- FR-6.4 Every transition creates approval_history record.
- FR-6.5 Version snapshot on submit, resubmit, client_approved.
- FR-6.6 Sr. edits proceed forward (audit log + Jr. notification, no loop back).

### FR-7 Client approval
- FR-7.1 Client (email-matched, Google Auth) views dispatched BOQ read-only.
- FR-7.2 Approve → client_approved (immutable, tender unlocks).
- FR-7.3 Revision → overall note + per-item remarks → client_revision.

### FR-8 BOQ aggregator
- FR-8.1 Multi-select any-status BOQs, live combined totals.
- FR-8.2 Save named snapshots; export PDF (A4) + Excel.
- FR-8.3 Handle deleted BOQs gracefully.

### FR-9 Tender management
- FR-9.1 Create on client_approved BOQ only; auto number.
- FR-9.2 Invite contractors, publish, 24h reminder.
- FR-9.3 Block unpublish after bid submitted.

### FR-10 Contractor bidding
- FR-10.1 See item/unit/qty/short_description only (no rates/totals).
- FR-10.2 Enter rates, save draft, submit final (locked).
- FR-10.3 Block after deadline; prevent viewing other bids.

### FR-11 Negotiation
- FR-11.1 Post-submit, pre-deadline: propose item rates + justification.
- FR-11.2 Sr. accept (update + recalc) or decline (counter-note).
- FR-11.3 Amendments stored, not versions.

### FR-12 Comparison matrix & award
- FR-12.1 Sr./Admin only: matrix with deviation colors + L1.
- FR-12.2 Export A3 PDF + Excel.
- FR-12.3 Atomic award: status + LOI PDF + emails. Tie = manual.

### FR-13 Activity log & notifications
- FR-13.1 Activity log: Admin only, records project/team/BOQ/tender events.
- FR-13.2 In-app notifications with unread badge, deep links, mark all read.
- FR-13.3 Email triggers (6 + award); retry 3× on failure.

### FR-14 Settings
- FR-14.1 Admin manages org name, currency, contact details.

---

## 3. Non-functional requirements

- NFR-1 (Security) RLS every table; masking views; server-side permission re-checks.
- NFR-2 (Performance) Editor recalc instant; matrix renders 100+ items × 5+ contractors.
- NFR-3 (Reliability) Autosave lossless; award transactional with rollback.
- NFR-4 (Usability) Mobile-first; Indian currency/date formats.
- NFR-5 (Auditability) Every rate change, approval, and award logged.
- NFR-6 (Maintainability) Zod schemas; generated columns; migrations carry RLS.
