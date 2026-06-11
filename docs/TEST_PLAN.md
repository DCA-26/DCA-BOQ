# TEST_PLAN.md — Verification (Final)

---

## A. Security (build-blocking)

| # | Test | Expected |
|---|---|---|
| S1 | Contractor calls BOQ items API | Only item_name, unit, quantity, short_description |
| S2 | Contractor queries another bid | Empty / 403 |
| S3 | Jr. reads vendor_bid_items | quoted_rate = NULL |
| S4 | Jr. opens comparison matrix | 403 |
| S5 | Client opens matrix / library | 403 |
| S6 | Jr. opens unassigned project | 403 |
| S7 | Client with wrong email | Denied |
| S8 | Direct DB query as contractor role | No masked fields |
| S9 | Spoofed role header on mutation | Rejected |

## B. Setup & auth

| # | Test | Expected |
|---|---|---|
| B1 | First-run setup wizard | Creates org + admin profile |
| B2 | Existing org, no profile | "Access Pending" screen |
| B3 | Each role logs in | Correct dashboard |
| B4 | Client tries email/pw | Google-only message |
| B5 | Deactivated login | Blocked with message |

## C. User management

| # | Test | Expected |
|---|---|---|
| C1 | Admin creates user | Account usable, activity logged |
| C2 | Duplicate email | Rejected |
| C3 | Sr. assigns Jr. to project | Jr. sees project |
| C4 | Assign duplicate | "Already on team" |
| C5 | Assign client/contractor | Filtered out |
| C6 | Remove Jr. with draft BOQs | Blocked until reassigned |

## D. Library

| # | Test | Expected |
|---|---|---|
| D1 | Add item | Appears, auto code |
| D2 | Negative rate | Blocked |
| D3 | Edit rate | Existing BOQs unchanged |
| D4 | Delete referenced item | Soft delete |
| D5 | Jr. add attempt | Blocked |

## E. Projects

| # | Test | Expected |
|---|---|---|
| E1 | Create project | Auto code, Sr auto-added |
| E2 | Project type selection | All 6 types work |
| E3 | Status change + activity | Logged correctly |
| E4 | Archive with open tender | Blocked |

## F. BOQ editor

| # | Test | Expected |
|---|---|---|
| F1 | Create BOQ with type + mode | draft, version 1, approval_history created |
| F2 | Create on unassigned/archived | Blocked |
| F3 | Civil calc | amount = qty × rate |
| F4 | Interior calc | area = L×W, amount = area×rate |
| F5 | GST + totals | Correct across all 6 GST slabs |
| F6 | Qty ≤ 0 / L or W = 0 | Blocked |
| F7 | Rate 0 / negative | Warn / block |
| F8 | Library import | Rows injected, editable, independent |
| F8a | Section without type | Blocked |
| F8b | Short + detailed description | Short inline, detailed on expand |
| F9 | Autosave 30s | "Saved"; failure keeps data |
| F10 | Submit with empty section | Specific error |
| F11 | Valid submit | Version snapshot, pending_sr_review, Sr notified |

## G. BOQ 7-state workflow

| # | Test | Expected |
|---|---|---|
| G1 | Sr. edits rate in review | Audit logged, Jr. notified, no loop back |
| G2 | Sr. reject without comment | Blocked |
| G3 | Sr. reject with comment | revision_required, version++, approval_history |
| G4 | Sr. approve | sr_approved, approval_history |
| G5 | Sr. dispatch w/o client email | Prompt to add |
| G6 | Sr. dispatch | client_review, email sent, approval_history |
| G7 | Client wrong Google account | Denied with hint |
| G8 | Client approve | client_approved, immutable, tender unlocks |
| G9 | Client revision no note | Blocked |
| G10 | Client revision + remarks | client_revision, approval_history, Jr. notified |
| G11 | Jr. resubmit | pending_sr_review, new version, approval_history |
| G12 | Edit client_approved BOQ | Read-only |

## H. Aggregator

| # | Test | Expected |
|---|---|---|
| H1 | Multi-select totals | Live combined subtotal/GST/grand |
| H2 | Save no name / 0 BOQs | Blocked |
| H3 | Export PDF/Excel | Branded, correct structure |
| H4 | Deleted BOQ in snapshot | Greyed + warning |

## I. Tender & bids

| # | Test | Expected |
|---|---|---|
| I1 | Create on non-approved | Blocked |
| I2 | Past deadline | Blocked |
| I3 | Publish 0 contractors | Blocked |
| I4 | Publish | Emails sent, published |
| I5 | Unpublish after bid | Blocked |
| I6 | Contractor view | item/unit/qty/short_description only |
| I7 | Submit bid | Locked, email, status |
| I8 | Submit after deadline | Blocked |
| I9 | Edit submitted bid | Read-only |

## J. Negotiation

| # | Test | Expected |
|---|---|---|
| J1 | Before submit | Blocked |
| J2 | After deadline | Blocked |
| J3 | Sr. accept | Item updated, bid recalced, no new version |
| J4 | Sr. decline + note | Contractor notified |

## K. Matrix & award

| # | Test | Expected |
|---|---|---|
| K1 | Color logic | green ±5 / red >+5 / orange <-5 |
| K2 | L1 highlight | Lowest total gold + badge |
| K3 | Export PDF/Excel | Correct with deviation cols |
| K4 | Export 0 bids | Blocked |
| K5 | Award L1 | Atomic: awarded, LOI, emails |
| K6 | Tie | Manual selection |
| K7 | Award before deadline | Warn + override |
| K8 | Transaction failure | Full rollback |
| K9 | Already awarded | Blocked |

## L. Activity, notifications, settings

| # | Test | Expected |
|---|---|---|
| L1 | Activity log (Admin) | Shows actions with icons, performer |
| L2 | Activity log (non-admin) | "Access Restricted" |
| L3 | Notification badge + deep link | Correct count + navigation |
| L4 | Email failure retry | 3× then Admin alert |
| L5 | Version list | v1..vN with actor/time |
| L6 | Settings save (Admin) | Org details updated |

## M. End-to-end journeys

| # | Journey |
|---|---|
| M1 | First-run setup → Admin creates users → Sr. creates project → assigns Jr. |
| M2 | Jr. builds BOQ (type+mode) → submits → Sr. approves → Sr. dispatches |
| M3 | Client requests revision → Jr. resubmits → Sr. re-approves → client approves |
| M4 | Jr. raises tender → invites 3 contractors → publish |
| M5 | Contractors bid → one negotiates → Sr. accepts → matrix → award L1 |
| M6 | Aggregator: combine 3 BOQs → export PDF + Excel |
