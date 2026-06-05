# API_REFERENCE.md — Endpoints & Server Actions

Conventions: all routes require auth; every mutation re-checks role server-side; RLS is the real boundary. Responses never include fields the caller's role cannot see. Errors return a friendly `message` plus a machine `code`.

---

## Auth & users

| Action | Method | Path | Role | Notes |
|---|---|---|---|---|
| Sign in | POST | `/api/auth/login` | all | email/pw; clients use Google OAuth |
| Sign out | POST | `/api/auth/logout` | all | |
| List users | GET | `/api/users` | admin | |
| Create user | POST | `/api/users` | admin | name, email, role, company, phone |
| Update user | PATCH | `/api/users/:id` | admin | |
| Deactivate user | POST | `/api/users/:id/deactivate` | admin | sets `is_active=false` |

## Projects & team

| Action | Method | Path | Role | Notes |
|---|---|---|---|---|
| List projects | GET | `/api/projects` | scoped | RLS scopes results |
| Create project | POST | `/api/projects` | admin, sr | auto code |
| Update project | PATCH | `/api/projects/:id` | admin, sr (own) | |
| Change status | POST | `/api/projects/:id/status` | admin, sr (own) | blocks archive w/ open tenders |
| List team | GET | `/api/projects/:id/team` | admin, sr (own), jr (member) | |
| Add team member | POST | `/api/projects/:id/team` | admin, sr (own) | assigns existing jr |
| Remove team member | DELETE | `/api/projects/:id/team/:userId` | admin, sr (own) | blocks if owns draft BOQs |

## Material library

| Action | Method | Path | Role |
|---|---|---|---|
| List/search | GET | `/api/library` | admin, sr, jr |
| Create item | POST | `/api/library` | admin, sr |
| Update item | PATCH | `/api/library/:id` | admin, sr |
| Soft-delete item | DELETE | `/api/library/:id` | admin, sr |

## BOQ

| Action | Method | Path | Role | Notes |
|---|---|---|---|---|
| List BOQs | GET | `/api/boqs?project=` | scoped | |
| Create BOQ | POST | `/api/boqs` | jr | on assigned project |
| Get BOQ | GET | `/api/boqs/:id` | scoped | via `boq_items_visible` |
| Add section | POST | `/api/boqs/:id/sections` | jr | |
| Reorder sections | PATCH | `/api/boqs/:id/sections/order` | jr | |
| Add item (manual) | POST | `/api/boqs/:id/items` | jr | |
| Import from library | POST | `/api/boqs/:id/items/import` | jr | multi-select |
| Update item | PATCH | `/api/boqs/:id/items/:itemId` | jr (draft), sr (review) | logs audit on rate/qty/gst |
| Delete item | DELETE | `/api/boqs/:id/items/:itemId` | jr | recalcs totals |
| Autosave draft | POST | `/api/boqs/:id/autosave` | jr | every 30s |
| Submit for review | POST | `/api/boqs/:id/submit` | jr | validates, freezes vN, notifies sr |
| Reject | POST | `/api/boqs/:id/reject` | sr | comment required |
| Approve & dispatch | POST | `/api/boqs/:id/dispatch` | sr | needs client email; emails client |
| Version history | GET | `/api/boqs/:id/versions` | admin, sr, jr | |
| Version diff | GET | `/api/boqs/:id/versions/diff?a=&b=` | admin, sr, jr | |

## Client portal

| Action | Method | Path | Role | Notes |
|---|---|---|---|---|
| View dispatched BOQ | GET | `/api/client/boqs/:id` | client | email-matched |
| Approve | POST | `/api/client/boqs/:id/approve` | client | → finalized |
| Request revision | POST | `/api/client/boqs/:id/revise` | client | overall note + per-item remarks |

## Aggregator

| Action | Method | Path | Role |
|---|---|---|---|
| List project BOQs + totals | GET | `/api/projects/:id/aggregator` | admin, sr, jr |
| Save aggregation | POST | `/api/aggregations` | admin, sr, jr |
| Get aggregation | GET | `/api/aggregations/:id` | admin, sr, jr |
| Export PDF | GET | `/api/aggregations/:id/export.pdf` | admin, sr, jr |
| Export Excel | GET | `/api/aggregations/:id/export.xlsx` | admin, sr, jr |
| Delete aggregation | DELETE | `/api/aggregations/:id` | admin, sr, jr |

## Tender & bids

| Action | Method | Path | Role | Notes |
|---|---|---|---|---|
| Create tender | POST | `/api/tenders` | sr, jr | finalized BOQ only |
| Invite contractors | POST | `/api/tenders/:id/invite` | sr, jr | |
| Publish | POST | `/api/tenders/:id/publish` | sr, jr | needs ≥1 invite; emails |
| View tender (contractor) | GET | `/api/tenders/:id` | contractor (invited) | item/unit/qty only |
| Save bid draft | POST | `/api/tenders/:id/bid/draft` | contractor | |
| Submit bid | POST | `/api/tenders/:id/bid/submit` | contractor | locks; blocked past deadline |
| Request negotiation | POST | `/api/tenders/:id/negotiate` | contractor | post-submit, pre-deadline |
| Resolve negotiation | POST | `/api/amendments/:id/resolve` | sr | accept/decline + note |
| Comparison matrix | GET | `/api/tenders/:id/matrix` | admin, sr | post-amendment rates |
| Export matrix PDF | GET | `/api/tenders/:id/matrix/export.pdf` | admin, sr | A3 |
| Export matrix Excel | GET | `/api/tenders/:id/matrix/export.xlsx` | admin, sr | |
| Award L1 | POST | `/api/tenders/:id/award` | admin, sr | atomic; LOI + emails; tie → manual |

## Notifications

| Action | Method | Path | Role |
|---|---|---|---|
| List notifications | GET | `/api/notifications` | all |
| Mark read | POST | `/api/notifications/:id/read` | all |
| Mark all read | POST | `/api/notifications/read-all` | all |

---

## Standard error codes

`AUTH_INVALID` · `FORBIDDEN` · `NOT_ASSIGNED` · `VALIDATION_FAILED` · `STATE_CONFLICT` (wrong status for action) · `DEADLINE_PASSED` · `ALREADY_AWARDED` · `TIE_REQUIRES_SELECTION` · `REFERENCED_CANNOT_DELETE` · `EMAIL_SEND_FAILED`.
