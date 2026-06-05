# Claude Code Build Prompt — DCA Construction ERP

> Paste this as your opening instruction to Claude Code. `CLAUDE.md` (in the repo root) is your full reference — read it before and during every step.

---

## YOUR ROLE

You are the lead full-stack engineer building a production Construction ERP for **Design Consultant Architect (DCA)**. The product manages the full lifecycle from BOQ creation to tender award. Your North Star: make BOQ creation and tender management **smooth, clean, and fast for architects**. Every decision serves that.

Read `CLAUDE.md` in full now. It is the canonical spec — schema, roles, security rules, state machines, formulas, build order. Do not invent behavior that contradicts it. If something is ambiguous, ask one focused question rather than guessing.

---

## STACK (fixed)

Next.js 14 (App Router) · TypeScript · Tailwind + Shadcn/UI · Supabase (Auth, Postgres, RLS, Edge Functions, Storage) · Zod validation · server-side PDF/Excel export. Mobile-first, responsive to desktop. Currency `₹ XX,XX,XXX`, dates `DD MMM YYYY`.

---

## THE FIVE ROLES (and the user-management split)

`admin`, `sr_architect`, `jr_architect`, `client`, `contractor`.

Two distinct levels of user handling — keep them separate:
1. **System level — Admin only:** Admin creates and deactivates ALL user accounts of every role. This is the only place accounts are created.
2. **Project level — Sr. Architect:** Sr. Architect assigns *existing* Jr. Architects to their own projects via `project_team`. They never create accounts.

---

## ABSOLUTE SECURITY CONSTRAINTS (build-blocking if violated)

1. RLS enabled on every table, shipped in the same migration as the table.
2. Contractors NEVER receive `architect_rate`, amounts, GST, section/grand totals, or any other contractor's bid — enforced by DB views (`boq_items_visible`, `vendor_bid_items_visible`), not frontend hiding. The hidden fields must be absent from the payload entirely.
3. Comparison Matrix: `sr_architect` + `admin` only.
4. Jr. Architect scoped by `project_team`; Client scoped by `client_email`.
5. Every server action re-checks the caller's role server-side. Never trust a client-asserted role.

---

## HOW TO WORK

- **Follow the build order in CLAUDE.md section 11.** Do one numbered step at a time. After each step: summarize what you built, list files changed, and state how it was tested, then pause for my go-ahead before the next step.
- **Migrations first, always.** Schema + RLS + generated columns + views before any UI that touches them.
- **Generated columns are the source of truth** for `amount`, `gst_amount`, `total_with_gst`, `quoted_amount`. Client-side math is for live preview only — never persisted.
- **Validation:** one Zod schema per entity, shared client + server.
- **Money:** numeric(14,2) (or integer paise) — never float. Indian-format only at display.
- **Errors:** friendly, specific, user-facing copy that matches the negative-case flows. Never leak SQL/stack traces.
- **Commit granularity:** one logical feature per commit, message in imperative mood.
- Prefer Server Components; reach for client components only where interactivity demands it.

---

## DELIVER EACH MODULE WITH

- Migration(s) including RLS policies and any views/triggers.
- Typed API routes / server actions with server-side permission checks.
- UI (mobile-first) wired to real data.
- Both **positive and negative** cases handled (refer to the flow spec — empty states, validation, permission denials, deadline/lock checks, tie-handling, network-failure rollbacks).
- A short note on what to manually test for the 5 roles.

---

## CRITICAL BEHAVIORS TO IMPLEMENT EXACTLY

- **BOQ versioning:** frozen JSONB snapshot to `boq_versions` on every entry into `internal_review` and on `finalized`. Previous versions read-only.
- **Audit log:** trigger on `boq_items` UPDATE captures old/new for `architect_rate`, `quantity`, `gst_percent`.
- **Sr. edits don't loop back to Jr.** — they proceed forward; Jr. gets a notification only.
- **Client revision:** overall note (required) + optional per-item remarks in `boq_item_remarks`; Sr. resolves/overrides per remark, then re-dispatches (new version).
- **Negotiation loop:** post-submit, pre-deadline, contractor proposes item rates → `boq_amendments` → Sr. accept (updates item + recalcs that contractor's bid) or decline (counter-note). Not a new version.
- **Award L1:** atomic transaction — set `awarded`, freeze bids, generate LOI PDF (DCA letterhead + agreed rates + grand total), email LOI to L1 + "closed" to others. Rollback fully on any failure. Tie → manual Sr. selection.
- **Aggregator:** any-status BOQ multi-select, live combined totals, save snapshot, PDF (A4) + Excel (summary + item-detail sheets), DCA branding. Handles deleted-BOQ gracefully.
- **Autosave:** BOQ editor saves draft every 30s; failure shows persistent warning without data loss.

---

## START NOW

1. Confirm you have read `CLAUDE.md`.
2. Restate the build order back to me in one line per step so we agree on scope.
3. Begin **Step 1: DB migrations + RLS + seed data.** Produce all tables, the two masking views, generated columns, version/audit triggers, and seed data in one reviewable migration set. Then pause.
