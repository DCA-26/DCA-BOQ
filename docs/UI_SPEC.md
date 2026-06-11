# UI_SPEC.md — Interface Specification (Final)

Mobile-first, responsive to desktop. Shadcn/UI on Tailwind. `₹ XX,XX,XXX`, `DD MMM YYYY`. DCA branding on exports.

---

## Navigation (sidebar per role)

| Item | Admin | Sr | Jr | Client | Contractor |
|---|---|---|---|---|---|
| Dashboard | ✅ | ✅ | ✅ | portal | ✅ |
| Projects | ✅ | ✅ | ✅ | ✅ (own) | ❌ |
| BOQs | ✅ "All BOQs" | ✅ "BOQ Reviews" | ✅ "My BOQs" | ❌ | ❌ |
| BOQ Library | ✅ | ✅ | view | ❌ | ❌ |
| Tenders | ✅ | ✅ | ✅ | ❌ | ✅ |
| BOQ Aggregator | ✅ | ✅ | ✅ | ❌ | ❌ |
| Team | ✅ | ❌ | ❌ | ❌ | ❌ |
| Activity | ✅ | ❌ | ❌ | ❌ | ❌ |
| Notifications | ✅ | ✅ | ✅ | ✅ | ✅ |
| Settings | ✅ | ❌ | ❌ | ❌ | ❌ |

Sidebar footer: user avatar initial, name, role label, collapse toggle, logout.

---

## Screens

### Setup wizard (first-run only)
Step 1: org name. Step 2: name, phone, company. "Complete Setup" button. Shows only when no org_settings + no profile.

### Dashboard
- **Admin:** "Welcome back, {name}" + stats grid (total/active/completed projects, team count) + recent projects (top 5) + recent activity (8 entries, admin only).
- **Sr. Architect:** assigned projects + BOQs pending review action cards.
- **Jr. Architect:** task cards — Drafts (N) / Revision Required (N) / Tenders Published (N).
- **Client:** own projects only → BOQs tab auto-selected.
- **Contractor:** invited tenders + deadline countdowns. No projects.

### Projects list
"New Project" (Admin/Sr only), search (name/location), status filter pills (All + 6 statuses), project cards → navigate to detail. Empty state with conditional create button.

### Project detail
Header: name, status badge, status dropdown (Admin/Sr). Meta row: location, client, start date, type. Tabs: Overview / Team / BOQs (count badge). Client sees BOQs tab only.

### Team management (global — Admin only)
Search + role filter, user table (name, contact, role badge, company, status), "Add Member" dialog (name, email, role, phone, company). Non-admins see "Access Restricted."

### Team management (inline on project)
Add member row (select user + role). Admin sees Sr+Jr options; Sr sees Jr only. Team list with remove button. Remove sets status=removed, logs activity, notifies.

### BOQs list
Role-aware: Admin sees all 7 statuses; Sr sees pending_sr_review through client_approved ("X BOQs awaiting your review" banner); Jr sees own BOQs only. Table: title/type/mode/version, project name/location, grand total, status badge.

### BOQ Editor
Two-column at xl: sections+items left, approval panel right (340px).
- **Header:** BOQ title, status badge, version, Save button.
- **Totals bar:** Sub Total, Total GST, Grand Total (3 cards).
- **Sections:** collapsible BOQSectionBlock per section, "Add Section" (dashed button).
- **Section block:** header (name, item count, total, delete), table (grip handle, item name, description, unit, qty, rate, GST%, amount, GST, total, delete), "Add Item" + "From Library" buttons. Read-only mode hides grip + delete.
- **Item row:** inline inputs, select for unit (18 options) and GST (0/5/9/12/18/28), auto-calc on change. Expand toggle for detailed_description.
- **Library picker modal:** search + category pills (dynamic), items table with checkbox, selected count + Insert(N) button. Inserts with qty=1 and library rate.
- **Autosave:** 30s, "Saved"/"Saving…"/"Save failed" indicator.

### Approval panel (right column)
Status badge + version. Notes textarea. Role-based action buttons:
- Jr (draft): "Submit for Review"
- Jr (revision_required/client_revision): "Resubmit"
- Sr (pending_sr_review): "Approve" / "Request Revision"
- Sr (sr_approved): "Send to Client"
- Client (client_review): "Approve BOQ" / "Request Revision"

History timeline: reverse-chronological approval_history entries.

### Create BOQ dialog
Fields: title (required), boq_type (9-option select, required), boq_mode (3-option select, default: detailed).

### Create Project dialog
Fields: name (required), type (6-option select, required), start date, location, client (select from active clients).

### Client portal (BOQ view)
Read-only with all financials. Per-item "Add remark" when requesting revision. Approve / Request Revision (required overall note).

### Contractor bid form (mobile-first)
Item/unit/qty/short_description + rate input + live amount. Running total. Save Draft / Submit Final. Post-submit: read-only + "Request Rate Negotiation."

### Comparison matrix (Sr/Admin)
Items by section × contractors. Rate + deviation %. Colors: green ±5%, red >+5%, orange <-5%. Gold L1 column. Export PDF (A3) / Excel. "Award to L1."

### BOQ aggregator
Project BOQ list with checkboxes. Live summary panel. Name + Save + Export PDF/Excel.

### Activity log (Admin only)
100 most recent entries. Color-coded action icons (blue/amber/emerald/red/purple/slate). Shows: action, details, performer, timestamp.

### Notifications
Bell + unread badge. Title, message, timestamp, read/unread. Click marks read. "Mark all read." Types color-coded: info (blue), assignment (emerald), removal (red), project_update (amber), system (slate).

### Settings (Admin only)
Fields: org name, currency, phone, email, address. Save button.

---

## Component states (always design)
Loading · empty · error · permission-denied · success/confirmation.

## Formatting helpers
Currency: `₹ XX,XX,XXX` (Indian grouping). Dates: `DD MMM YYYY`. Status badges: consistent colors. Deviation colors: matrix only.

## Accessibility
Touch targets ≥ 44px. Tables → stacked cards on mobile. Keyboard reachable. Color never sole signal.
