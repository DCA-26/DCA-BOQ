# TEST_PLAN.md — Verification

Covers positive and negative cases per module. Every row should pass before release. Security tests are non-negotiable.

---

## A. Security (must all pass — build-blocking)

| # | Test | Expected |
|---|---|---|
| S1 | Contractor calls BOQ items API | Payload has only item_name, unit, quantity — no rate/amount/totals |
| S2 | Contractor queries another contractor's bid | Empty / 403 at DB layer |
| S3 | Jr. Architect reads `vendor_bid_items` | `quoted_rate` is NULL |
| S4 | Jr. opens comparison matrix URL | 403 |
| S5 | Client opens matrix / library URL | 403 |
| S6 | Jr. opens unassigned project | 403 / NOT_ASSIGNED |
| S7 | Client opens BOQ with non-matching email | Denied |
| S8 | Disable RLS check: direct DB query as contractor role | No masked fields returned |
| S9 | Mutation with spoofed client role header | Server re-check rejects |

---

## B. Auth & users

| # | Test | Expected |
|---|---|---|
| B1 | Each role logs in | Correct dashboard |
| B2 | Client tries email/pw | Google-only message |
| B3 | Deactivated login | Deactivated message |
| B4 | Admin creates user | Account usable |
| B5 | Duplicate email | Rejected |
| B6 | Sr. tries to create account | Not available |

---

## C. Projects & team

| # | Test | Expected |
|---|---|---|
| C1 | Create project | Auto code, Sr. set |
| C2 | Sr. assigns Jr. | Jr. sees project |
| C3 | Assign duplicate | "Already on team" |
| C4 | Assign client/contractor | Filtered out |
| C5 | Remove Jr. with draft BOQs | Blocked until reassigned |
| C6 | Archive with open tender | Blocked |

---

## D. Library

| # | Test | Expected |
|---|---|---|
| D1 | Add item | Appears, auto code |
| D2 | Negative rate | Blocked |
| D3 | Edit rate | Existing BOQ items unchanged |
| D4 | Delete referenced item | Soft delete only |
| D5 | Jr. add attempt | Blocked |

---

## E. BOQ editor

| # | Test | Expected |
|---|---|---|
| E1 | Create on assigned project | draft, BOQ number |
| E2 | Create on unassigned/archived | Blocked |
| E3 | Civil calc | amount = qty × rate |
| E4 | Interior calc | area = L×W, amount = area×rate |
| E5 | GST + totals | Correct gst, section, grand |
| E6 | Qty ≤ 0 / L or W = 0 | Blocked |
| E7 | Rate 0 / negative | Warn / block |
| E8 | Library import | Rows injected, editable, independent |
| E8a | Add section without type | Blocked: "Select a section type" |
| E8b | Item short + detailed description | Short shown inline; detailed shown on expand and in detailed export |
| E9 | Autosave 30s | "Saved"; failure keeps data |
| E10 | Submit with empty section | Specific error |
| E11 | Valid submit | v1 frozen, internal_review, Sr. notified |

---

## F. Review & approval

| # | Test | Expected |
|---|---|---|
| F1 | Sr. edits rate | Audit logged, Jr. notified, no loop back |
| F2 | Reject without comment | Blocked |
| F3 | Reject with comment | draft, revision_count++, new version, Jr. notified |
| F4 | Dispatch w/o client email | Prompt to add |
| F5 | Dispatch | client_dispatched, email sent |
| F6 | Edit finalized/dispatched | Read-only |

---

## G. Client

| # | Test | Expected |
|---|---|---|
| G1 | Wrong Google account | Denied with email hint |
| G2 | View dispatched | All financials shown |
| G3 | Approve | finalized, immutable, team notified, tender unlocks |
| G4 | Revision no note | Blocked |
| G5 | Revision + per-item remarks | Routed to Sr., remarks highlighted |
| G6 | Old link after re-dispatch | "Newer version sent" |

---

## H. Aggregator

| # | Test | Expected |
|---|---|---|
| H1 | Multi-select totals | Live combined subtotal/GST/grand |
| H2 | Save no name / 0 BOQs | Blocked |
| H3 | Export PDF/Excel | Branded, correct structure |
| H4 | Deleted BOQ in snapshot | Greyed + warning |

---

## I. Tender & bids

| # | Test | Expected |
|---|---|---|
| I1 | Create on non-finalized | Blocked |
| I2 | Past deadline | Blocked |
| I3 | Publish 0 contractors | Blocked |
| I4 | Publish | Emails sent, published |
| I5 | Unpublish after bid | Blocked |
| I6 | Contractor view | item/unit/qty only |
| I7 | Submit bid | Locked, email, status updated |
| I8 | Submit after deadline | Blocked |
| I9 | Edit submitted bid | Read-only |
| I10 | 24h reminder | Non-bidders emailed |

---

## J. Negotiation

| # | Test | Expected |
|---|---|---|
| J1 | Negotiate before submit | Blocked |
| J2 | Negotiate after deadline | Blocked |
| J3 | Sr. accept | Item updated, bid recalced, contractor notified, no new version |
| J4 | Sr. decline + note | Contractor notified |

---

## K. Matrix & award

| # | Test | Expected |
|---|---|---|
| K1 | Color logic | green ±5 / red >+5 / orange <−5 |
| K2 | L1 highlight | Lowest total gold + badge |
| K3 | Export PDF/Excel | A3 PDF; Excel with deviation cols |
| K4 | Export 0 bids | Blocked |
| K5 | Award L1 | Atomic: awarded, LOI to L1, closed to others |
| K6 | Tie | Manual selection required |
| K7 | Award before deadline | Warn + override |
| K8 | Award failure mid-txn | Full rollback, Admin alerted |
| K9 | Award already-awarded | Blocked |

---

## L. Notifications & versions

| # | Test | Expected |
|---|---|---|
| L1 | Unread badge + deep link | Correct count and navigation |
| L2 | Deep link to lost-access resource | Friendly message |
| L3 | Email failure retry | 3× then Admin alert |
| L4 | Version list | v1..vN with actor/time |
| L5 | Diff two versions | Highlighted changes |
| L6 | Single version | Compare disabled |

---

## M. End-to-end role journeys

| # | Journey |
|---|---|
| M1 | Admin creates users → Sr. creates project → assigns Jr. |
| M2 | Jr. builds BOQ → submits → Sr. approves → dispatches |
| M3 | Client requests revision → Sr. resolves → re-dispatch → client approves |
| M4 | Jr. raises tender → invites 3 contractors → publish |
| M5 | Contractors bid → one negotiates → Sr. accepts → matrix → award L1 |
| M6 | Aggregator: combine 3 BOQs → export PDF + Excel |
