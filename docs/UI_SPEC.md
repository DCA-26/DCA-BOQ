# UI_SPEC.md — Interface Specification

Mobile-first, responsive to desktop. Shadcn/UI on Tailwind. Indian currency `₹ XX,XX,XXX`, dates `DD MMM YYYY`. Exports branded "Design Consultant Architect (DCA)".

---

## Navigation (sidebar)

Each role sees only its items:

| Item | Admin | Sr | Jr | Client | Contractor |
|---|---|---|---|---|---|
| Dashboard | ✅ | ✅ | ✅ | portal | ✅ |
| Projects | ✅ | ✅ | ✅ | ❌ | ❌ |
| All BOQs | ✅ | ✅ | ✅ | ❌ | ❌ |
| BOQ Library | ✅ | ✅ | view | ❌ | ❌ |
| My Tasks | ❌ | ❌ | ✅ | ❌ | ❌ |
| Tenders | ✅ | ✅ | ✅ | ❌ | ✅ |
| BOQ Aggregator | ✅ | ✅ | ✅ | ❌ | ❌ |
| Team | ✅ | ✅ | ❌ | ❌ | ❌ |
| Users | ✅ | ❌ | ❌ | ❌ | ❌ |
| Activity | ✅ | ✅ | ❌ | ❌ | ❌ |
| Notifications | ✅ | ✅ | ✅ | ✅ | ✅ |
| Settings | ✅ | ✅ | ✅ | ✅ | ✅ |

---

## Dashboards

- **Admin:** project stats, BOQ status pie chart, user count, recent activity, entry to user management.
- **Sr. Architect:** action cards for BOQs pending review; tenders awaiting evaluation.
- **Jr. Architect:** task cards — Drafts (N) / Revision Required (N) / Tenders Published (N).
- **Client:** clean portal — current BOQ, Approve / Request Revision, no internal chrome, no rates hidden (client sees all financials).
- **Contractor:** invited tenders with live deadline countdowns and per-tender bid status.

---

## Key screens

### Project detail
Header with name, status badge, status dropdown; meta row (Location, Client, Start Date, Type). Tabs: Overview · Team · BOQs (count badge). (Matches the existing reference screens.)

### Material library
Title + "Add Item". Search field + category dropdown. Table: Item Name (+ description line) · Category badge · Unit · Rate (₹) · GST % · Actions (edit/delete). (Matches existing reference.)

### BOQ editor (most important screen)
- Spreadsheet-like, grouped by sections; drag to reorder sections and items.
- "Add Section" prompts for a **section type** (Civil / Electrical / Plumbing / Interior / HVAC / Fire Safety / Finishing / Landscaping / Other) + name; per-section "Add Item" + "Import from Library".
- Each item row shows **short description** (one-line default) inline; an expand/▸ toggle reveals/edits the **detailed description** (dimensions, colour, size, finish, grade). Detailed description is optional.
- Import modal: searchable, category tabs, multi-select, inject into current section.
- Inline editable cells; auto-calc on every keystroke (path depends on section type).
- Sticky summary panel: Subtotal · GST breakdown · Grand Total.
- Autosave indicator ("Saved" / "Saving…" / "Save failed"); 30s cadence.
- Status banner + actions appropriate to role and state (Submit / Reject+comment / Approve & Dispatch).
- "Version History" entry; rejection/revision notes shown prominently when present.

### Client portal (BOQ view)
Read-only sections with totals and T&Cs; per-item "Add remark" when requesting revision; Approve / Request Revision (with required overall note).

### Tender — contractor bid form (mobile-first)
Rows: Item · Unit · Quantity · "Your Rate (₹/unit)" input · live amount. Running total at bottom. Save Draft / Submit Final (confirm modal). Post-submit read-only with "Request Rate Negotiation".

### Comparison matrix (Sr/Admin)
Rows = items by section; columns = Architect Rate + each contractor (rate + deviation %). Color cells (green/red/orange). Section subtotals; grand total row with gold L1 column + badge. Export PDF (A3) / Excel. "Award to L1".

### BOQ aggregator
Project BOQ list with checkboxes (number, title, status, grand total). Live summary panel (selected list, combined subtotal/GST/grand total). Name field; Save; Export PDF/Excel. Saved aggregations list.

### Notifications
Bell with unread badge; list with title, message, timestamp, read state; deep links; "mark all read".

---

## Component states (always design these)

Loading · empty · error · permission-denied · success/confirmation. Empty states use the documented copy (e.g. "No items found for '{query}'.").

---

## Formatting helpers

- Currency: Indian grouping, prefix `₹`, e.g. `₹ 44,85,000`.
- Dates: `DD MMM YYYY`, e.g. `16 Mar 2026`.
- Status badges: consistent color per status across the app.
- Deviation colors in matrix only; never reuse them for unrelated status.

---

## Accessibility & responsiveness

Touch targets ≥ 44px; tables collapse to stacked cards on mobile where practical (bid form especially); all interactive controls keyboard-reachable; color is never the only signal (pair with text/badge).
