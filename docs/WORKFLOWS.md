# WORKFLOWS.md — All Flows (Positive & Negative)

This is the behavioral source of truth. Every case below maps to a test in `TEST_PLAN.md`.

---

## 1. Authentication & role routing

**Positive**
- Each role logs in and lands on its own dashboard (Admin / Sr / Jr / Client portal / Contractor).
- Client uses Google OAuth via an email invite link.
- Contractor follows a tender deep link, logs in, lands on the tender list.

**Negative**
- Wrong password → "Invalid credentials" (no account enumeration).
- Client attempts email/password → "Clients must sign in with Google."
- Deactivated user → "Your account has been deactivated. Contact your administrator."
- Cross-role URL access (contractor → `/boq/123`, jr → unassigned project) → 403 + redirect.
- Expired session → redirect to login with "Session expired."

---

## 2. User management

**Positive (Admin)**
- Admin creates an account (name, email, role, company, phone) → user can log in.
- Admin deactivates/reactivates a user.

**Positive (Sr. Architect, project level)**
- Sr. assigns existing Jr. Architects to an owned project → they appear on the project and in their dashboard.

**Negative**
- Duplicate email → "A user with this email already exists."
- Sr. tries to create an account → not available; Sr. only assigns existing users.
- Assign the same person twice → "Already on the team."
- Assign a client/contractor to a team → filtered out of the picker.
- Remove a Jr. who owns draft BOQs → blocked until reassigned.

---

## 3. Material library

**Positive**
- Admin/Sr. view, search, filter by category; add and edit items.
- Library rate change leaves existing BOQ items unchanged.

**Negative**
- Jr./Client/Contractor → no add/edit; library hidden or read-only as applicable.
- Negative rate → "Rate must be positive."
- Invalid GST → dropdown only (0/5/9/12/18/28).
- Delete a referenced item → "Used in N BOQs. Deactivate instead." (soft delete).

---

## 4. BOQ creation & editing (Jr. Architect)

**Positive**
- Create BOQ on assigned project → `BOQ-YYYY-NNN`, status `draft`.
- Add sections, each with a **section type** (Civil / Electrical / Plumbing / Interior / HVAC / Fire Safety / Finishing / Landscaping / Other) and a name; drag to reorder; add items manually or via library import (multi-select).
- Each item carries a **short description** (system default, one line, shown in tables and contractor view) and an optional **detailed description** (material spec: dimensions, colour, size, finish, grade) shown on expand and in detailed exports.
- Live calc: interior-type sections use `area = L × W`, `amount = area × rate`; all other types use `amount = qty × rate`; `gst = amount × gst%/100`; section and grand totals update on keystroke.
- Autosave every 30s; manual save anytime.
- Submit runs validation, freezes v1, sets `internal_review`, notifies Sr. (in-app + email).

**Negative**
- Create on unassigned/archived project → blocked.
- Add a section without choosing a section type → "Select a section type."
- Submit with zero sections / empty section → specific inline error.
- Quantity ≤ 0, length/width = 0 → validation error.
- Rate = 0 → allowed with warning toast; negative rate → blocked.
- Autosave network failure → persistent warning, no data loss; tab close → native "leave page" prompt.

---

## 5. BOQ review & approval (Sr. Architect)

**Positive**
- Review `internal_review` BOQs on owned projects; edit rate/qty/gst inline.
- Each edit logs to `boq_audit_log` and notifies Jr. ("Sr. adjusted rate on X from A to B").
- Reject → mandatory comment → back to `draft`, `revision_count++`, new version frozen, Jr. notified with reason.
- Approve & dispatch → requires client email → `client_dispatched`, `dispatch_date` set, client emailed.

**Negative**
- Edit a `client_dispatched`/`finalized` BOQ → read-only.
- Reject without comment → "A reason for rejection is required."
- Dispatch with no client email → prompt to add it first.
- Email failure → logged, retried 3×, Admin alerted on final failure.

---

## 6. Client approval

**Positive**
- Email-matched client views BOQ read-only with all financials and T&Cs.
- Approve → confirm → `finalized` (immutable), final snapshot, team notified, "Raise Tender" unlocks.
- Request revision → required overall note + optional per-item remarks → routed to Sr. queue.

**Negative**
- Wrong Google account → "This BOQ was sent to {email}."
- Access a `draft`/`internal_review` BOQ → "Not yet ready for your review."
- Access after finalize → read-only, no action buttons.
- Old email link after a newer dispatch → "A newer version has been sent."
- Empty overall note or empty remark → validation error.

**Sr. handles revision**
- Sees overall note + highlighted per-item remarks; edits; marks remarks resolved; re-dispatches (new version).
- Re-dispatch with unresolved remarks → warning + override.

---

## 7. BOQ aggregator

**Positive**
- Multi-select any-status BOQs in a project; live combined subtotal, GST, grand total.
- Name and save snapshot; export PDF (A4, DCA letterhead) and Excel (summary + item detail).
- Re-open, re-export, delete saved aggregations.

**Negative**
- No name / zero BOQs selected → validation error.
- Deleted BOQ in a saved aggregation → "[BOQ deleted]" greyed row + warning.
- Mixed-status export → allowed with a "some BOQs not finalized" disclaimer.

---

## 8. Tender management

**Positive**
- Raise tender on a finalized BOQ → `TND-YYYY-NNN`, `draft`.
- Set future deadline, site-visit/bid-bond options; invite contractors (existing or by email); publish → emails sent; `published`.
- 24h pre-deadline reminder to non-bidders.

**Negative**
- Create on non-finalized BOQ → blocked.
- Past deadline → "Deadline must be in the future."
- Publish with zero contractors → blocked.
- Unpublish after a bid submitted → blocked.

---

## 9. Contractor bidding

**Positive**
- View invited tender: item / unit / quantity only.
- Enter rate → live `quoted_amount = rate × qty`; running total at bottom.
- Save draft; Submit Final → confirm → locked; confirmation email; invitation status `bid_submitted`.

**Negative**
- Access an uninvited tender → 403.
- Submit after deadline → blocked.
- Submit with ₹0 rates → warning + override.
- Edit a submitted bid → read-only.
- Attempt to view another bid / architect rate → impossible (RLS).

---

## 10. Negotiation

**Positive**
- After submit, before deadline: contractor proposes item rate(s) + justification → `boq_amendments` pending → Sr. notified.
- Sr. accept → item rate updated, contractor bid recalculated, contractor notified.
- Sr. decline → optional counter-note, contractor notified. Loop repeats until deadline.

**Negative**
- Negotiate after deadline / before submitting → blocked with message.
- Sr. accept after deadline → blocked.

---

## 11. Comparison matrix & award (Sr./Admin)

**Positive**
- Matrix: rows = items by section, columns = architect rate + each contractor, deviation % per cell.
- Colors: green ±5%, red > +5%, orange < −5%. Lowest grand total = gold "L1" column.
- Export A3 PDF and Excel (benchmark + deviation columns).
- Award L1 (atomic): `awarded`, bids frozen, LOI PDF generated, L1 emailed LOI, others emailed "closed", team notified.

**Negative**
- Jr./Client/Contractor access → 403.
- Export with 0 bids → blocked.
- Tie → both "L1 (Tie)", manual selection required.
- Award before deadline → warning + override.
- Transaction failure → full rollback, Admin alerted.
- Award an already-awarded tender → blocked.

---

## 12. Notifications & version history

**Positive**
- Bell badge shows unread count; deep links to the resource; "mark all read."
- Version history lists v1..vN with timestamp and actor; compare shows highlighted diffs.

**Negative**
- Deep link to a now-inaccessible resource → "No longer available or no access."
- Single version → compare disabled.
- Corrupt/missing snapshot → "Version data unavailable."
