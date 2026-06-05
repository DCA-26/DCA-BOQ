# BUSINESS_RULES.md — Logic & Calculations

The authoritative rules for computation, state, and edge handling. The database is the source of truth for all money.

---

## 1. Calculation engine

Triggers: on create / update / delete of a BOQ item.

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

Bid amount:
  quoted_amount = quoted_rate × quantity
```

The formula path is selected by the section's `section_type`: Interior-type sections use the area calculation; all other trade types use quantity × rate.

`amount`, `gst_amount`, `total_with_gst`, `quoted_amount` are **generated columns**. Client-side math is preview only and is never persisted.

Money is stored as numeric(14,2) or integer paise — never float. Indian grouping (`₹ XX,XX,XXX`) is applied at display only.

---

## 2. BOQ state machine

```
draft → internal_review → client_dispatched → finalized
  ↑            │                   │
  └─ Sr rejects (comment required, revision_count++, new version)
               │                   │
               └───────────────────┴─ client requests revision → Sr resolves → re-dispatch (new version)
```

Transition ownership:
- `jr_architect`: draft → internal_review
- `sr_architect`: internal_review → draft (reject), internal_review → client_dispatched
- `client`: client_dispatched → finalized, or request revision
- After `finalized`: immutable; "Raise Tender" unlocks.

---

## 3. Versioning vs amendments

| | Version | Amendment |
|---|---|---|
| Stored in | `boq_versions` (JSONB snapshot) | `boq_amendments` (single item delta) |
| Trigger | entry into `internal_review`, and `finalized` | contractor negotiation accepted |
| Scope | whole BOQ | one item rate |
| Window | any submission gate | tender published, before deadline |
| Effect | freezes a read-only snapshot | updates `boq_items.architect_rate` + recalcs that bid |

First submit = v1; each rejection/revision cycle increments. Previous versions are read-only forever.

---

## 4. Sr. Architect edit rule

Sr. edits during `internal_review` do NOT loop back to Jr. They proceed forward. Each change writes `boq_audit_log` (field, old, new, actor, timestamp) and notifies Jr. — no action required from Jr.

---

## 5. Client revision rule

- Overall note required; per-item remarks optional (`boq_item_remarks`).
- Status stays `client_dispatched` until Sr. resolves and re-dispatches.
- Sr. can mark each remark resolved; re-dispatch with unresolved remarks is allowed with a warning.
- `revision_count` increments and is surfaced to the client ("Revision N").

---

## 6. Library independence

`material_library.standard_rate` pre-fills `boq_item.architect_rate` on import. After import the two are independent — changing the library rate has zero effect on existing BOQ items. Referenced library items are soft-deleted (`is_active = false`), never hard-deleted.

---

## 7. Negotiation rules

- Allowed only when `tender.status = published AND NOW() < submission_deadline` AND the contractor has submitted a bid.
- Sr. accept → item rate updated, amendment recorded, contractor's `vendor_bid_items.quoted_rate` synced, contractor notified.
- Sr. decline → optional counter-note, contractor notified.
- Loop may repeat until the deadline. After deadline, no amendments.

---

## 8. Comparison matrix & L1

```
deviation% = (contractor_rate − architect_rate) / architect_rate × 100
green   : |deviation| ≤ 5%
red     : deviation > +5%   (over budget)
orange  : deviation < −5%   (suspiciously low)
L1      : lowest grand total → entire column gold + "L1" badge
```

Matrix uses post-amendment rates. Tie on lowest total → flag both "L1 (Tie)", require manual Sr. selection.

---

## 9. Award rule (atomic)

On "Award to L1", in a single transaction:
1. `tenders.status = awarded`
2. Freeze all bids (read-only)
3. Generate LOI PDF (DCA letterhead, winning contractor, agreed item rates, grand total, signature block, date)
4. Email LOI PDF to L1
5. Email "tender closed, thank you" to all other contractors (no financials)
6. Notify project team in-app

Any step failing rolls back the whole transaction; status unchanged; Admin alerted. Awarding an already-awarded tender is blocked.

---

## 10. Validation thresholds

- Quantity > 0; length/width > 0 for interior items.
- Rate ≥ 0 (0 allowed with warning; negative blocked).
- GST ∈ {0, 5, 9, 12, 18, 28}.
- Tender deadline must be in the future.
- At least one section per BOQ; at least one item per section.
- At least one contractor before tender publish.

---

## 11. Email & retry

Six triggers (dispatch, client approve, client revision, tender invite, bid submitted, 24h reminder) + award emails. Sender `noreply@dcaarchitects.com` / "Design Consultant Architect (DCA)". Failed sends set `email_sent = false`, retry 3× at 15-minute intervals, alert Admin on final failure. All links deep-link to the authenticated destination.
