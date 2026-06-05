# SRS — DCA Construction ERP

**Software Requirements Specification** · Version 1.0

---

## 1. Introduction

### 1.1 Purpose
This document specifies the functional and non-functional requirements for the DCA Construction ERP, a multi-tenant system for managing BOQs and tenders.

### 1.2 Definitions
- **BOQ** — Bill of Quantities: a structured list of work items with quantities and rates.
- **Section** — a logical grouping inside a BOQ (Civil, Electrical, etc.).
- **Tender** — an invitation to contractors to bid on a finalized BOQ.
- **L1** — the lowest total bid; the default award target.
- **RLS** — Row-Level Security (Postgres/Supabase).
- **LOI** — Letter of Intent issued to the awarded contractor.
- **Amendment** — a single-item rate change agreed during negotiation.
- **Version** — a frozen full snapshot of a BOQ at a submission gate.

### 1.3 Stack
Next.js 14, TypeScript, Tailwind + Shadcn/UI, Supabase (Auth/DB/RLS/Edge Functions/Storage), Zod.

---

## 2. Overall description

### 2.1 Roles
`admin`, `sr_architect`, `jr_architect`, `client`, `contractor` (stored in `profiles.role`).

### 2.2 User management levels
- **System level (Admin):** create/deactivate all accounts.
- **Project level (Sr. Architect):** assign existing Jr. Architects to owned projects.

### 2.3 Assumptions and dependencies
- Email delivery via a transactional provider through a Supabase Edge Function.
- Clients authenticate with Google OAuth; internal users and contractors use email/password.
- PDF and Excel generation run server-side.

---

## 3. Functional requirements

> IDs are referenced by the test plan.

### FR-1 Authentication & routing
- FR-1.1 The system shall authenticate users and route each role to its dashboard.
- FR-1.2 The system shall restrict clients to Google OAuth.
- FR-1.3 The system shall deny deactivated accounts with a clear message.
- FR-1.4 The system shall enforce route access by role and project membership server-side.

### FR-2 User management (Admin)
- FR-2.1 Admin shall create users of any role with name, email, role, company, phone.
- FR-2.2 Admin shall deactivate/reactivate users via `is_active`.
- FR-2.3 The system shall prevent duplicate-email accounts.

### FR-3 Project management
- FR-3.1 Admin/Sr. Architect shall create projects with auto `project_code`.
- FR-3.2 Sr. Architect shall assign existing Jr. Architects via `project_team`.
- FR-3.3 The system shall prevent assigning clients/contractors as team members.
- FR-3.4 The system shall block removing a team member who owns draft BOQs until reassigned.
- FR-3.5 The system shall block archiving a project with open tenders.

### FR-4 Material library
- FR-4.1 Admin/Sr. Architect shall create/edit library items with valid GST values.
- FR-4.2 Library rate changes shall not affect existing BOQ items.
- FR-4.3 The system shall soft-delete library items referenced by BOQs.
- FR-4.4 Jr. Architect, Client, Contractor shall not modify the library.

### FR-5 BOQ creation & editing
- FR-5.1 Jr. Architect shall create a BOQ on an assigned, non-archived project.
- FR-5.2 The system shall require at least one section, each with at least one item, before submit.
- FR-5.3 The editor shall support manual item entry and multi-select library import.
- FR-5.3a Each section shall have a `section_type` (Civil/Electrical/Plumbing/Interior/HVAC/Fire Safety/Finishing/Landscaping/Other) that determines the calculation path.
- FR-5.3b Each item shall carry a default `short_description` and an optional `detailed_description` (dimensions, colour, size, finish, grade).
- FR-5.4 The system shall compute amount, GST, section total, grand total per the formula set.
- FR-5.5 The editor shall autosave drafts every 30 seconds without data loss on failure.
- FR-5.6 Jr. Architect shall always see `architect_rate`.

### FR-6 BOQ review & approval
- FR-6.1 Sr. Architect shall review BOQs in `internal_review` on owned projects.
- FR-6.2 Sr. Architect rate/qty edits shall write to `boq_audit_log` and notify Jr. Architect.
- FR-6.3 Sr. Architect rejection shall require a comment, return to `draft`, and bump `revision_count`.
- FR-6.4 Sr. Architect approval shall require a client email and set `client_dispatched`.

### FR-7 Versioning & audit
- FR-7.1 The system shall write a frozen snapshot to `boq_versions` on every entry into `internal_review` and on `finalized`.
- FR-7.2 Previous versions shall be read-only.
- FR-7.3 The system shall provide a version history viewer with side-by-side diff.

### FR-8 Client approval
- FR-8.1 Client (email-matched) shall view a dispatched BOQ read-only with all financials.
- FR-8.2 Client shall approve (→ `finalized`, immutable) or request revision.
- FR-8.3 Revision requests shall capture a required overall note and optional per-item remarks.
- FR-8.4 The system shall route revision back to the Sr. Architect for resolution and re-dispatch.

### FR-9 BOQ aggregator
- FR-9.1 Sr./Jr. Architect shall multi-select any-status BOQs in a project and see live combined totals.
- FR-9.2 The system shall save named aggregation snapshots.
- FR-9.3 The system shall export aggregations to branded PDF (A4) and Excel (summary + detail).
- FR-9.4 The system shall handle deleted BOQs in saved aggregations gracefully.

### FR-10 Tender management
- FR-10.1 Sr./Jr. Architect shall create a tender only on a finalized BOQ.
- FR-10.2 The system shall require a future submission deadline.
- FR-10.3 The system shall invite contractors and email each on publish.
- FR-10.4 The system shall send a 24h reminder to non-bidders.
- FR-10.5 The system shall block unpublishing after any bid is submitted.

### FR-11 Contractor bidding
- FR-11.1 Contractor shall view only item name, unit, quantity for invited tenders.
- FR-11.2 Contractor shall enter rates, see live amounts, save drafts, and submit a final locked bid.
- FR-11.3 The system shall block bids after the deadline.
- FR-11.4 The system shall prevent any contractor from seeing others' bids or architect rates.

### FR-12 Negotiation
- FR-12.1 After submitting and before the deadline, a contractor shall request item rate changes with justification.
- FR-12.2 Sr. Architect shall accept (update item, recalc that bid) or decline (counter-note) per item.
- FR-12.3 Amendments shall write to `boq_amendments` and not create a new BOQ version.
- FR-12.4 The system shall block amendments after the deadline.

### FR-13 Comparison matrix & award
- FR-13.1 Sr. Architect/Admin only shall view the matrix with deviation colors and L1 highlight.
- FR-13.2 The system shall export the matrix to A3 PDF and Excel.
- FR-13.3 Award to L1 shall be atomic: set `awarded`, freeze bids, generate LOI PDF, email L1 and others.
- FR-13.4 The system shall require manual selection on a tie.

### FR-14 Notifications
- FR-14.1 The system shall show in-app notifications with unread counts and deep links.
- FR-14.2 The system shall send the six defined email triggers plus award emails.
- FR-14.3 The system shall retry failed emails 3× and alert Admin on final failure.

---

## 4. Non-functional requirements

- NFR-1 (Security) RLS enabled on every table; financial fields masked via DB views; all mutations re-check role server-side.
- NFR-2 (Performance) Editor recalculation is instant; matrix renders 100+ items across 5+ contractors smoothly.
- NFR-3 (Reliability) Autosave is lossless on failure; award is transactional with full rollback.
- NFR-4 (Usability) Mobile-first; `₹ XX,XX,XXX` and `DD MMM YYYY` formats.
- NFR-5 (Auditability) Every rate change, approval, and award is logged with actor + timestamp.
- NFR-6 (Maintainability) Shared Zod schemas; generated columns as financial truth; migrations carry their own RLS.

---

## 5. Data integrity rules

- Generated columns (`amount`, `gst_amount`, `total_with_gst`, `quoted_amount`) are computed in the database only.
- Money stored as numeric(14,2) or integer paise; never float.
- Soft delete preserves referenced records for audit.
