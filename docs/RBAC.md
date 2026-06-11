# RBAC.md — Roles & Permissions (Final)

## User management — two levels
1. **System level — Admin only.** Creates/deactivates ALL accounts.
2. **Project level — Sr. Architect.** Assigns existing Jr. Architects to own projects.

---

## Permission matrix

| Capability | Admin | Sr. Architect | Jr. Architect | Client | Contractor |
|---|---|---|---|---|---|
| First-run setup | ✅ | ❌ | ❌ | ❌ | ❌ |
| Manage org settings | ✅ | ❌ | ❌ | ❌ | ❌ |
| Create/deactivate users | ✅ | ❌ | ❌ | ❌ | ❌ |
| View activity log | ✅ | ❌ | ❌ | ❌ | ❌ |
| Create project | ✅ | ✅ | ❌ | ❌ | ❌ |
| Change project status | ✅ | ✅ (own) | ❌ | ❌ | ❌ |
| Manage project team | ✅ (Sr+Jr) | ✅ (Jr only, own) | ❌ | ❌ | ❌ |
| Manage material library | ✅ | ✅ | ❌ (view) | ❌ | ❌ |
| Create BOQ | ✅ | ✅ (assigned) | ✅ (assigned) | ❌ | ❌ |
| Edit BOQ (draft/revision) | ✅ | ✅ (assigned) | ✅ (assigned) | ❌ | ❌ |
| Edit BOQ (pending_sr_review) | ✅ | ✅ (assigned) | ❌ | ❌ | ❌ |
| Submit BOQ for review | ✅ | ❌ | ✅ | ❌ | ❌ |
| Approve/reject BOQ (Sr) | ✅ | ✅ | ❌ | ❌ | ❌ |
| Dispatch to client | ✅ | ✅ | ❌ | ❌ | ❌ |
| Approve/revise (Client) | ❌ | ❌ | ❌ | ✅ | ❌ |
| See architect_rate | ✅ | ✅ | ✅ | ✅ | ❌ |
| Use BOQ aggregator | ✅ | ✅ | ✅ | ❌ | ❌ |
| Create tender | ✅ | ✅ | ✅ (approved) | ❌ | ❌ |
| Submit bid | ❌ | ❌ | ❌ | ❌ | ✅ |
| Request negotiation | ❌ | ❌ | ❌ | ❌ | ✅ |
| Accept/decline negotiation | ✅ | ✅ | ❌ | ❌ | ❌ |
| View comparison matrix | ✅ | ✅ | ❌ | ❌ | ❌ |
| Award L1 | ✅ | ✅ | ❌ | ❌ | ❌ |

---

## Field-level masking

| Field | Contractor | Jr. Architect | Client | Sr./Admin |
|---|---|---|---|---|
| architect_rate | hidden | visible | visible | visible |
| amounts, GST, totals | hidden | visible | visible | visible |
| own quoted_rate | visible | hidden | n/a | visible |
| others' quoted_rate | hidden | hidden | n/a | visible |

Hidden = absent from API payload.

---

## Access scoping

- **Admin:** everything.
- **Sr. Architect:** projects where sr_architect_id = self.
- **Jr. Architect:** projects where project_team has self with status = active.
- **Client:** projects where client_id = self; BOQs in client_review/client_approved only.
- **Contractor:** tenders where tender_invitations has self. Dashboard + notifications only.
