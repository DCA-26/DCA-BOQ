# API_REFERENCE.md — Endpoints & Server Actions (Final)

All routes require auth. Every mutation re-checks role server-side. RLS is the real boundary.

---

## Setup & auth

| Action | Method | Path | Role |
|---|---|---|---|
| First-run setup | POST | `/api/setup` | first user only |
| Sign in | POST | `/api/auth/login` | all |
| Sign out | POST | `/api/auth/logout` | all |

## Users

| Action | Method | Path | Role |
|---|---|---|---|
| List users | GET | `/api/users` | admin |
| Create user | POST | `/api/users` | admin |
| Update user | PATCH | `/api/users/:id` | admin |
| Deactivate | POST | `/api/users/:id/deactivate` | admin |

## Org settings

| Action | Method | Path | Role |
|---|---|---|---|
| Get settings | GET | `/api/settings` | admin |
| Update settings | PATCH | `/api/settings` | admin |

## Projects & team

| Action | Method | Path | Role |
|---|---|---|---|
| List projects | GET | `/api/projects` | scoped by role |
| Create project | POST | `/api/projects` | admin, sr |
| Update project | PATCH | `/api/projects/:id` | admin, sr (own) |
| Change status | POST | `/api/projects/:id/status` | admin, sr (own) |
| List team | GET | `/api/projects/:id/team` | admin, sr (own), jr (member) |
| Add team member | POST | `/api/projects/:id/team` | admin, sr (own) |
| Remove member | DELETE | `/api/projects/:id/team/:userId` | admin, sr (own) |

## Material library

| Action | Method | Path | Role |
|---|---|---|---|
| List/search | GET | `/api/library` | admin, sr, jr |
| Create item | POST | `/api/library` | admin, sr |
| Update item | PATCH | `/api/library/:id` | admin, sr |
| Soft-delete | DELETE | `/api/library/:id` | admin, sr |

## BOQ

| Action | Method | Path | Role |
|---|---|---|---|
| List BOQs | GET | `/api/boqs?project=` | scoped |
| Create BOQ | POST | `/api/boqs` | jr, sr, admin |
| Get BOQ | GET | `/api/boqs/:id` | scoped (via boq_items_visible) |
| Add section | POST | `/api/boqs/:id/sections` | jr, sr, admin |
| Reorder sections | PATCH | `/api/boqs/:id/sections/order` | jr |
| Add item | POST | `/api/boqs/:id/items` | jr |
| Import from library | POST | `/api/boqs/:id/items/import` | jr |
| Update item | PATCH | `/api/boqs/:id/items/:itemId` | jr (draft), sr (review), admin |
| Delete item | DELETE | `/api/boqs/:id/items/:itemId` | jr |
| Delete section | DELETE | `/api/boqs/:id/sections/:sectionId` | jr |
| Save all (autosave) | POST | `/api/boqs/:id/save` | jr, sr, admin |
| Submit for review | POST | `/api/boqs/:id/submit` | jr |
| Sr. approve | POST | `/api/boqs/:id/approve` | sr, admin |
| Sr. reject | POST | `/api/boqs/:id/reject` | sr, admin |
| Dispatch to client | POST | `/api/boqs/:id/dispatch` | sr, admin |
| Resubmit | POST | `/api/boqs/:id/resubmit` | jr |
| Version history | GET | `/api/boqs/:id/versions` | admin, sr, jr |
| Approval history | GET | `/api/boqs/:id/approval-history` | admin, sr, jr |

## Client portal

| Action | Method | Path | Role |
|---|---|---|---|
| View dispatched BOQ | GET | `/api/client/boqs/:id` | client |
| Approve | POST | `/api/client/boqs/:id/approve` | client |
| Request revision | POST | `/api/client/boqs/:id/revise` | client |

## Aggregator

| Action | Method | Path | Role |
|---|---|---|---|
| List project BOQs | GET | `/api/projects/:id/aggregator` | admin, sr, jr |
| Save aggregation | POST | `/api/aggregations` | admin, sr, jr |
| Get aggregation | GET | `/api/aggregations/:id` | admin, sr, jr |
| Export PDF | GET | `/api/aggregations/:id/export.pdf` | admin, sr, jr |
| Export Excel | GET | `/api/aggregations/:id/export.xlsx` | admin, sr, jr |
| Delete | DELETE | `/api/aggregations/:id` | admin, sr, jr |

## Tender & bids

| Action | Method | Path | Role |
|---|---|---|---|
| Create tender | POST | `/api/tenders` | sr, jr, admin |
| Invite contractors | POST | `/api/tenders/:id/invite` | sr, jr, admin |
| Publish | POST | `/api/tenders/:id/publish` | sr, jr, admin |
| Contractor view | GET | `/api/tenders/:id` | contractor (invited) |
| Save bid draft | POST | `/api/tenders/:id/bid/draft` | contractor |
| Submit bid | POST | `/api/tenders/:id/bid/submit` | contractor |
| Request negotiation | POST | `/api/tenders/:id/negotiate` | contractor |
| Resolve negotiation | POST | `/api/amendments/:id/resolve` | sr, admin |
| Comparison matrix | GET | `/api/tenders/:id/matrix` | admin, sr |
| Export matrix PDF | GET | `/api/tenders/:id/matrix/export.pdf` | admin, sr |
| Export matrix Excel | GET | `/api/tenders/:id/matrix/export.xlsx` | admin, sr |
| Award L1 | POST | `/api/tenders/:id/award` | admin, sr |

## Activity & notifications

| Action | Method | Path | Role |
|---|---|---|---|
| List activity | GET | `/api/activity` | admin |
| List notifications | GET | `/api/notifications` | all |
| Mark read | POST | `/api/notifications/:id/read` | all |
| Mark all read | POST | `/api/notifications/read-all` | all |

---

## Error codes

`AUTH_INVALID` · `FORBIDDEN` · `NOT_ASSIGNED` · `VALIDATION_FAILED` · `STATE_CONFLICT` · `DEADLINE_PASSED` · `ALREADY_AWARDED` · `TIE_REQUIRES_SELECTION` · `REFERENCED_CANNOT_DELETE` · `EMAIL_SEND_FAILED` · `SETUP_REQUIRED` · `ACCESS_PENDING`
