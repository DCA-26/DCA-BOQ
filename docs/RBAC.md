# RBAC.md — Roles & Permissions

Enforcement is layered: RLS at the database (the real boundary) + server-side re-checks on every mutation + frontend guards (convenience only).

---

## User management has two levels

1. **System level — Admin only.** Creates and deactivates ALL accounts of every role. The only place accounts are born.
2. **Project level — Sr. Architect.** Assigns *existing* Jr. Architects to owned projects via `project_team`. Never creates accounts.

---

## Permission matrix

| Capability | Admin | Sr. Architect | Jr. Architect | Client | Contractor |
|---|---|---|---|---|---|
| Create/deactivate user accounts | ✅ | ❌ | ❌ | ❌ | ❌ |
| Create project | ✅ | ✅ | ❌ | ❌ | ❌ |
| Assign team to project | ✅ | ✅ (own) | ❌ | ❌ | ❌ |
| Manage material library | ✅ | ✅ | ❌ (view) | ❌ | ❌ |
| Create BOQ | ✅ | ✅ | ✅ (assigned) | ❌ | ❌ |
| Edit BOQ sections/items | ✅ | ✅ | ✅ (draft) | ❌ | ❌ |
| Edit architect_rate | ✅ | ✅ | ✅ (draft) | ❌ | ❌ |
| See architect_rate | ✅ | ✅ | ✅ | ✅ | ❌ |
| Submit BOQ for review | ❌ | ❌ | ✅ | ❌ | ❌ |
| Review/approve/reject BOQ | ✅ | ✅ | ❌ | ❌ | ❌ |
| Dispatch BOQ to client | ✅ | ✅ | ❌ | ❌ | ❌ |
| Approve / request revision | ❌ | ❌ | ❌ | ✅ | ❌ |
| View version history | ✅ | ✅ | ✅ | ❌ | ❌ |
| Use BOQ aggregator | ✅ | ✅ | ✅ | ❌ | ❌ |
| Create tender | ✅ | ✅ | ✅ (finalized) | ❌ | ❌ |
| Invite contractors | ✅ | ✅ | ✅ | ❌ | ❌ |
| View tender (item/unit/qty) | ✅ | ✅ | ✅ | ❌ | ✅ (invited) |
| Submit bid | ❌ | ❌ | ❌ | ❌ | ✅ |
| See own bid rates | ✅ | ✅ | ❌ | ❌ | ✅ |
| See other contractors' bids | ✅ | ✅ | ❌ | ❌ | ❌ |
| Request rate negotiation | ❌ | ❌ | ❌ | ❌ | ✅ |
| Accept/decline negotiation | ✅ | ✅ | ❌ | ❌ | ❌ |
| View comparison matrix | ✅ | ✅ | ❌ | ❌ | ❌ |
| Award L1 | ✅ | ✅ | ❌ | ❌ | ❌ |
| View audit log | ✅ | ✅ (own projects) | ❌ | ❌ | ❌ |

---

## Field-level masking (critical)

| Field | Contractor | Jr. Architect | Client | Sr./Admin |
|---|---|---|---|---|
| `architect_rate` | hidden | visible | visible | visible |
| `amount`, `gst_amount`, totals | hidden | visible | visible | visible |
| own `quoted_rate` | visible | hidden | n/a | visible |
| other contractors' `quoted_rate` | hidden | hidden | n/a | visible |

Hidden = absent from the API/view payload, not merely hidden in the UI.

---

## Access scoping

- **Sr. Architect:** projects where `sr_architect_id = self`.
- **Jr. Architect:** projects where a `project_team` row matches `self`.
- **Client:** BOQs where `project.client_email = self.email`, status `client_dispatched`/`finalized`.
- **Contractor:** tenders where a `tender_invitations` row matches `self`.
- **Admin:** everything.
