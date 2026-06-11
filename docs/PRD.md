# PRD — DCA Construction ERP (Final)

**Company:** Design Consultant Architect (DCA)
**Version:** 2.0 (merged Base44 prototype + original spec)

---

## 1. Problem statement

Architecture firms manage BOQ and tendering through scattered spreadsheets, email, and manual comparisons. Slow, error-prone, and leaks pricing. DCA needs a single system where a BOQ flows from draft to tender award — fast, auditable, and with strict financial confidentiality.

## 2. Goal

Make BOQ creation and tender management smooth, clean, and fast for architects, while guaranteeing contractors never see internal rates or each other's bids.

## 3. Success metrics

- 50-item BOQ created in under 20 minutes.
- Zero incidents of contractor rate leaks.
- Full audit trail on 100% of rate changes and approvals.
- Tender goes from approved BOQ to award with zero data re-entry.

## 4. Target users

Admin (manage system), Sr. Architect (run projects, approve, award), Jr. Architect (build BOQs), Client (approve BOQs), Contractor (bid on tenders).

## 5. Scope

### In scope (v1)
First-run setup wizard, org settings, two-level user management, project management (6 types, 6 statuses), material library, BOQ editor with 9 types and 3 modes, 7-state approval workflow with versioning, approval history, activity logging, client portal with per-item remarks, BOQ aggregator, tender creation and blind bidding, contractor negotiation, comparison matrix with L1, atomic award with LOI, in-app + email notifications, audit log, settings.

### Out of scope (v1)
Payment processing, GST filing, contractor ratings, native mobile apps, multi-language, accounting integration.

## 6. Key product decisions (locked)

- 7-state BOQ machine with sr_approved as explicit intermediate.
- BOQ-level type + mode; section-level type for calc path.
- Dual descriptions (short + detailed) on items.
- Jr. always sees rates. Sr. edits don't loop back.
- Library independence after import. GST: 0/5/9/12/18/28.
- Versions = full snapshots. Amendments = surgical line-item changes.
- Award is atomic. Tie = manual selection.

## 7. Related documents

SRS.md, WORKFLOWS.md, DATA_MODEL.md, RBAC.md, API_REFERENCE.md, BUSINESS_RULES.md, UI_SPEC.md, TEST_PLAN.md, CLAUDE.md, CLAUDE_CODE_PROMPT.md.
