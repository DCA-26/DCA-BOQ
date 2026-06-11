# WORKFLOWS.md — All Flows (Positive & Negative) — Final

---

## 1. First-run setup

**Positive**
- First user opens app → no org, no profile → setup wizard appears.
- Step 1: enter org name. Step 2: enter name, phone, company.
- "Complete Setup" → creates `organization_settings` + admin `profiles` + activity log → dashboard loads.

**Negative**
- Org exists but no profile for current user → "Access Pending" screen, must wait for Admin to add them.
- Org name empty → "Organization name is required."
- Name empty → "Your name is required."

---

## 2. Authentication & role routing

**Positive**
- Each role logs in → lands on its dashboard (Admin / Sr / Jr / Client portal / Contractor).
- Client uses Google OAuth via email invite link.
- Contractor follows tender deep link → logs in → tender list.

**Negative**
- Wrong password → "Invalid credentials."
- Client tries email/password → "Clients must sign in with Google."
- Deactivated user → "Your account has been deactivated. Contact your administrator."
- Cross-role URL access → 403 + redirect.
- Expired session → redirect to login.

---

## 3. User management

**Positive (Admin — system level)**
- Admin opens Team page → sees all users with name, contact, role badge, company, status.
- "Add Member" → fill name (required), email (required), role (required), phone, company → creates profile → logs activity.
- Admin deactivates/reactivates a user.

**Positive (Sr. Architect — project level)**
- Sr. opens Project Detail → Team tab → "Add member" → select existing user + role (Jr only) → add.
- Admin on project can add Sr or Jr.
- Team list shows avatar, name, email, role badge, remove button.
- Remove → sets `project_team.status = removed` → logs activity → notifies user.

**Negative**
- Duplicate email → "A user with this email already exists."
- Sr. tries to create an account → not available; only assigns existing users.
- Assign same person twice → "Already on the team."
- Assign client/contractor to team → filtered out of picker.
- Remove Jr. who owns draft BOQs → blocked until BOQs reassigned.

---

## 4. Material library

**Positive**
- Admin/Sr. view, search, filter by category; add and edit items.
- Library rate change leaves existing BOQ items unchanged (independent).

**Negative**
- Jr. → view only; no add/edit. Client/Contractor → no access.
- Negative rate → "Rate must be positive."
- Invalid GST → dropdown only (0/5/9/12/18/28).
- Delete referenced item → soft delete (`is_active = false`).

---

## 5. Project management

**Positive**
- Admin/Sr. creates project → fill: name (required), type (6 options, required), start date, location, client (from active clients) → auto code `PROJ-YYYY-NNN`, status defaults to `draft`.
- If creator is Sr. Architect → auto-added to `project_team`.
- Admin/Sr. can change status via dropdown on project detail (draft/active/on_hold/completed/cancelled/archived).
- Status change logs activity.

**Negative**
- Empty project name → validation error.
- Archive with open tenders → blocked.
- Jr. tries to create → button hidden, API blocked.

---

## 6. BOQ creation & editing (Jr. Architect)

**Positive**
- Jr. opens assigned project → BOQs tab → "New BOQ" → fill: title (required), boq_type (9 options, required), boq_mode (3 options, default: detailed) → creates as `draft`, version 1.
- Creates `approval_history` record (action: created).
- Add sections, each with a **section type** (9 options) + name; drag to reorder.
- Add items manually (inline row) or via library picker (search, category pills, multi-select, inject into section with qty=1 and library rate).
- Each item has **short description** (inline) and optional **detailed description** (expand toggle).
- Live calc: interior-type → `area = L×W`, `amount = area × rate`; others → `amount = qty × rate`; GST + section/grand totals update on keystroke.
- Autosave every 30s; manual "Save" button always available.
- Save flow: iterate all items → create new / update existing → recalculate BOQ totals → update BOQ record.

**Negative**
- Create on unassigned/archived project → blocked.
- Section without type → "Select a section type."
- Submit with zero sections / empty section → specific error.
- Qty ≤ 0, L/W = 0 → blocked. Rate = 0 → warning; negative → blocked.
- Autosave failure → persistent warning, data preserved locally.
- Section delete → deletes all items in section first, then section.

---

## 7. BOQ review & approval (7-state workflow)

### 7A. Jr. submits (draft → pending_sr_review)
- Jr. clicks "Submit for Review" → validation → confirm modal.
- `status = pending_sr_review` → version snapshot (v1) → `approval_history` (action: submitted) → Sr. notified.

### 7B. Sr. reviews (pending_sr_review)
- Sr. dashboard shows action cards ("X BOQs awaiting your review" banner).
- Opens BOQ → can edit rates/qty/gst inline → each edit logged to `boq_audit_log`, Jr. notified.
- **Approve** → `status = sr_approved` → `approval_history` (action: sr_approved).
- **Reject** → mandatory comment → `status = revision_required` → `revision_count++` → new version snapshot → `approval_history` (action: sr_rejected) → Jr. notified with reason.

### 7C. Sr. dispatches to client (sr_approved → client_review)
- Sr. clicks "Send to Client" → requires client email on project.
- `status = client_review` → `dispatch_date = NOW()` → `approval_history` (action: dispatched) → email sent to client.

### 7D. Client reviews (client_review)
- Client clicks email link → Google Auth → sees BOQ read-only with all financials.
- **Approve** → `status = client_approved` → BOQ immutable → final snapshot → team notified → "Raise Tender" unlocks.
- **Request Revision** → required overall note + optional per-item remarks → `status = client_revision` → `revision_count++` → `approval_history` (action: client_revision) → Sr. notified.

### 7E. Handling revisions
- Jr. sees revision_required or client_revision BOQs in dashboard.
- Jr. edits and clicks "Resubmit" → `status = pending_sr_review` → new version snapshot → `approval_history` (action: resubmitted).
- Cycle repeats through 7B→7C→7D.

**Negative**
- Sr. edits client_approved BOQ → read-only.
- Reject without comment → blocked.
- Dispatch without client email → prompt to add.
- Wrong Google account for client → denied with email hint.
- Client accesses non-dispatched BOQ → "Not yet ready."

---

## 8. BOQ aggregator

**Positive**
- Multi-select any-status BOQs in a project; live combined subtotal/GST/grand total.
- Name and save snapshot; export PDF (A4, DCA letterhead) and Excel (summary + item detail).

**Negative**
- No name / zero BOQs → blocked.
- Deleted BOQ in aggregation → "[BOQ deleted]" greyed + warning.
- Mixed-status export → disclaimer note.

---

## 9. Tender management

**Positive**
- Raise tender on client_approved BOQ → `TND-YYYY-NNN`, `draft`.
- Set future deadline, site-visit/bid-bond; invite contractors; publish → emails sent.
- 24h reminder to non-bidders.

**Negative**
- Create on non-approved BOQ → blocked.
- Past deadline → blocked.
- Publish with zero contractors → blocked.
- Unpublish after bid submitted → blocked.

---

## 10. Contractor bidding

**Positive**
- View invited tender: item/unit/qty/short_description only.
- Enter rate → live amount; save draft; submit final → locked; confirmation email.

**Negative**
- Uninvited tender → 403. After deadline → blocked. Edit submitted → read-only.
- View other bids / architect rate → impossible (RLS).

---

## 11. Negotiation

**Positive**
- Post-submit, pre-deadline: contractor proposes item rates + justification → Sr. notified.
- Sr. accept → item updated, bid recalced, contractor notified. Sr. decline → counter-note.

**Negative**
- After deadline / before submit → blocked.

---

## 12. Comparison matrix & award (Sr./Admin)

**Positive**
- Matrix: items by section × contractors, deviation %, color coded, L1 gold.
- Export A3 PDF + Excel. Award L1 atomic: awarded, bids frozen, LOI PDF, emails.

**Negative**
- Jr./Client/Contractor → 403. Export 0 bids → blocked. Tie → manual. Transaction failure → rollback.

---

## 13. Activity log & notifications

**Positive**
- Activity log: Admin sees all actions with icons, performer, timestamp (100 most recent).
- Notifications: bell badge with unread count, deep links, mark all read.

**Negative**
- Activity log for non-admins → "Access Restricted."
- Dead deep link → "No longer available."
- Email failure → retry 3× → Admin alert.

---

## 14. Settings

**Positive**
- Admin opens Settings → edits org name, currency, phone, email, address → saves.

**Negative**
- Non-admin → page hidden / 403.
