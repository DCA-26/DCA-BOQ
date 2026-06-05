# PRD — DCA Construction ERP (BOQ & Tender Management System)

**Company:** Design Consultant Architect (DCA)
**Document type:** Product Requirements Document
**Version:** 1.0
**Status:** Approved for build

---

## 1. Problem statement

Architecture firms manage Bill of Quantities (BOQ) and tendering through scattered spreadsheets, email threads, and manual rate comparisons. This is slow, error-prone, and leaks confidential pricing to the wrong parties. DCA needs a single system where a BOQ flows cleanly from a junior architect's draft to a client-approved tender award — fast, auditable, and with strict control over who sees money.

## 2. Goal

Make BOQ creation and tender management smooth, clean, and fast for architects, while guaranteeing that contractors never see internal rates or each other's bids.

## 3. Success metrics

- Time to create a 50-item BOQ reduced to under 20 minutes (vs. spreadsheet baseline).
- Zero incidents of a contractor viewing architect rates or another contractor's bid.
- Full audit trail available for 100% of BOQ rate changes and approvals.
- A tender goes from finalized BOQ to awarded with no data re-entry.

## 4. Target users

| User | Need |
|------|------|
| Admin | Manage all users and oversee the system. |
| Sr. Architect | Run projects, control rates, approve work, award tenders. |
| Jr. Architect | Build BOQs quickly using a reusable material library. |
| Client | Review and approve a BOQ without seeing internal chrome. |
| Contractor | Bid on invited tenders without seeing estimates or rivals. |

## 5. Scope

### In scope (v1)
Project management, two-level user management (Admin system-level, Sr. Architect project-level), material library, BOQ editor with live calculation, BOQ approval workflow with versioning, client approval portal, BOQ aggregator, tender creation and blind bidding, contractor rate negotiation, comparison matrix with L1 selection, award with LOI, notifications (in-app + email), audit log.

### Out of scope (v1)
Payment processing, GST filing integration, contractor performance ratings, mobile native apps, multi-language, accounting/ledger integration, document version control beyond BOQ snapshots.

## 6. Core user flows (summary)

1. Admin creates user accounts for all roles.
2. Admin or Sr. Architect creates a project; Sr. Architect assigns Jr. Architects.
3. Jr. Architect builds a BOQ (sections + items, manual or library import) and submits.
4. Sr. Architect reviews, edits rates if needed, approves, dispatches to client.
5. Client approves or requests revision with per-item remarks.
6. On finalize, a tender is raised and contractors are invited.
7. Contractors submit blind bids; may request rate negotiation before deadline.
8. Sr. Architect compares bids in the matrix and awards L1; LOI is emailed.

## 7. Key product decisions (locked)

- **Jr. Architect always sees rates** — it is their own work.
- **Sr. edits do not loop back** to Jr.; Jr. is notified only.
- **Library rates are independent** once imported into a BOQ.
- **Versions** are full snapshots at submission gates; **amendments** are surgical line-item changes during bidding (not versions).
- **Negotiation** is a first-class loop between contractor and Sr. Architect, bounded by the bid deadline.
- **Aggregator** works on any-status BOQs for billing/reporting and never changes BOQ state.
- **Award is atomic** — status, LOI PDF, and emails succeed together or roll back.

## 8. Non-functional requirements

- **Security:** RLS on every table; financial fields masked via DB views; server-side permission re-checks on all mutations.
- **Performance:** BOQ editor recalculates instantly on keystroke; matrix renders for 100+ items across 5+ contractors without lag.
- **Reliability:** autosave every 30s with no data loss on failure; email retries 3× before alerting Admin.
- **Usability:** mobile-first; Indian currency and date formats throughout.
- **Auditability:** every rate change, approval, and award is logged with actor and timestamp.

## 9. Release criteria

All 17 build-order steps complete, every positive and negative case in the flow spec handled, and all five role journeys pass end-to-end testing with RLS verified at the database layer.

## 10. Related documents

`SRS.md`, `WORKFLOWS.md`, `DATA_MODEL.md`, `RBAC.md`, `API_REFERENCE.md`, `BUSINESS_RULES.md`, `UI_SPEC.md`, `TEST_PLAN.md`, `CLAUDE.md`.
