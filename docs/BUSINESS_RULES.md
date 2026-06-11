# BUSINESS_RULES.md — Logic & Calculations (Final)

---

## 1. Calculation engine

Triggers: on create/update/delete of a BOQ item.

```
Standard item (section_type = Civil/Electrical/Plumbing/HVAC/etc):
  amount = quantity × architect_rate

Interior-type item (section_type = Interior, has length & width):
  area   = length × width
  amount = area × architect_rate

Common (all items):
  gst_amount     = amount × gst_percent / 100
  total_with_gst = amount + gst_amount

Section total = SUM(total_with_gst) WHERE section_id = current
Grand total   = SUM(section_total)  WHERE boq_id    = current

BOQ-level totals:
  total_amount = SUM(amount) all items
  total_gst    = SUM(gst_amount) all items
  grand_total  = SUM(total_with_gst) all items

Bid:
  quoted_amount = quoted_rate × quantity
```

Formula path selected by `section_type` and presence of length/width.
Generated columns are DB truth. Client-side math is preview only.
Money: numeric(14,2), never float. Indian grouping at display only.

---

## 2. BOQ state machine (7 states — final)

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
- Jr: draft → pending_sr_review, revision_required → pending_sr_review, client_revision → pending_sr_review
- Sr: pending_sr_review → sr_approved, pending_sr_review → revision_required (reject + comment), sr_approved → client_review (dispatch + client email)
- Client: client_review → client_approved, client_review → client_revision (+ remarks)
- After client_approved: BOQ is immutable. Tender unlocks.

Key: `sr_approved` is an intermediate state. Sr. approves internally, then dispatches as a separate action.

---

## 3. Versioning vs amendments

| | Version | Amendment |
|---|---|---|
| Stored in | `boq_versions` (JSONB) | `boq_amendments` (single item) |
| Trigger | submit, resubmit, client_approved | contractor negotiation accepted |
| Scope | whole BOQ snapshot | one item rate |
| Window | submission gates | tender published, before deadline |
| Effect | frozen read-only snapshot | updates architect_rate + recalcs bid |

First submit = v1. Each rejection/revision + resubmit increments version.

---

## 4. Approval history

Every BOQ status change creates an `approval_history` record: action, performer, notes, from/to status, version number. Actions: created, submitted, sr_approved, sr_rejected, dispatched, client_approved, client_revision, resubmitted.

---

## 5. Sr. Architect edit rule

Sr. edits during `pending_sr_review` proceed forward (no loop back to Jr.). Each change writes `boq_audit_log` and notifies Jr. — no action required from Jr.

---

## 6. Client revision rule

Overall note required; per-item remarks optional. Status becomes `client_revision`. Jr. sees it in their dashboard, edits, resubmits → back to `pending_sr_review`. Per-item remarks stored in `boq_item_remarks`, Sr. can mark resolved before dispatching again.

---

## 7. Library independence

Library rates pre-fill `architect_rate` on import. After import: independent. Library changes don't affect existing BOQs. Referenced items soft-deleted only.

---

## 8. BOQ types and modes

**boq_type** (on BOQ): classifies the whole BOQ (civil, electrical, plumbing, interior, hvac, fire_safety, finishing, landscaping, other).
**section_type** (on section): classifies the section and determines the calc path.
**boq_mode**: detailed (default, line-by-line items), lump_sum, schedule_of_rates.

Library items are tagged with `boq_type` for filtering in the picker modal.

---

## 9. Negotiation rules

Allowed only when `tender.status = published AND NOW() < deadline` AND contractor has submitted. Sr. accept → item updated, amendment recorded, bid recalced. Sr. decline → counter-note. Loop repeats until deadline.

---

## 10. Comparison matrix & L1

```
deviation% = (contractor_rate − architect_rate) / architect_rate × 100
green   : |deviation| ≤ 5%
red     : deviation > +5%
orange  : deviation < −5%
L1      : lowest grand total → gold column + badge
tie     : flag both, manual Sr. selection
```

Matrix uses post-amendment rates.

---

## 11. Award rule (atomic)

On "Award to L1", single transaction: (1) tenders.status = awarded, (2) freeze all bids, (3) generate LOI PDF (DCA letterhead + agreed rates + total), (4) email LOI to L1, (5) email "closed" to others, (6) notify team. Any failure → full rollback.

---

## 12. Validation thresholds

- Quantity > 0; length/width > 0 for interior items.
- Rate ≥ 0 (0 allowed with warning; negative blocked).
- GST ∈ {0, 5, 9, 12, 18, 28}.
- Tender deadline must be future.
- ≥1 section per BOQ; ≥1 item per section.
- ≥1 contractor before tender publish.

---

## 13. Activity logging

System-wide `activity_log` records project, team, BOQ, and tender lifecycle events with actor, timestamp, and entity reference. Admin-only view. Action types: project_created, project_status_changed, team_member_added, team_member_removed, user_created, boq_created, boq_status_changed, tender_created, bid_submitted, system_setup.
