# Claude Code Build Prompt — DCA Construction ERP (Final)

> Paste this as your opening instruction to Claude Code. `CLAUDE.md` (in the repo root) is your full reference.

---

## YOUR ROLE

You are the lead full-stack engineer building a production Construction ERP for **Design Consultant Architect (DCA)**. The product manages BOQ creation to tender award. North Star: make this **smooth, clean, and fast for architects**.

Read `CLAUDE.md` in full now. It is the canonical spec. Do not invent behavior that contradicts it. If ambiguous, ask one question rather than guessing.

---

## STACK (fixed)

Next.js 14 (App Router) · TypeScript · Tailwind + Shadcn/UI · Supabase (Auth, Postgres, RLS, Edge Functions, Storage) · Zod validation · server-side PDF/Excel export. Mobile-first. Currency `₹ XX,XX,XXX`, dates `DD MMM YYYY`.

---

## THE FIVE ROLES

`admin`, `sr_architect`, `jr_architect`, `client`, `contractor`.

Two user-management levels:
1. **System level — Admin only:** Creates and deactivates ALL accounts.
2. **Project level — Sr. Architect:** Assigns existing Jr. Architects to own projects via `project_team`.

---

## CRITICAL THINGS THAT CHANGED FROM EARLIER BUILDS

If this codebase already has work from a previous build round, these are the refinements to apply:

1. **BOQ status is now 7 states** (not 5): draft → pending_sr_review → sr_approved → client_review → client_approved. Plus: revision_required (Sr rejects) and client_revision (client requests changes). `sr_approved` is a new intermediate state between Sr. approval and client dispatch.
2. **BOQ has `boq_type`** (9 types) and **`boq_mode`** (detailed/lump_sum/schedule_of_rates) at the BOQ level. Sections still have `section_type`.
3. **Items have two descriptions**: `short_description` (one-line default) and `detailed_description` (optional material spec: dimensions, colour, size, finish).
4. **`approval_history`** table replaces the old `boq_revision_notes`. Records every status transition with action, actor, notes, from/to status, version number.
5. **`activity_log`** table tracks project/team/BOQ/tender lifecycle events system-wide (Admin-only view).
6. **`organization_settings`** table + first-run **setup wizard**.
7. **`client_revision_requests`** table for structured client revision tracking.
8. **Project types**: residential/commercial/industrial/institutional/mixed_use/other.
9. **Project statuses** now include `draft` and `cancelled`.
10. **Rate field** is `architect_rate` (not `estimated_rate`).
11. **GST options**: 0/5/9/12/18/28 (full Indian slabs, not just 0/9/18).
12. **18 unit options** (see CLAUDE.md §7).

---

## ABSOLUTE SECURITY CONSTRAINTS (build-blocking)

1. RLS enabled on every table, shipped in the same migration.
2. Contractors NEVER receive `architect_rate`, amounts, GST, totals, or other bids — enforced by DB views.
3. Comparison Matrix: `sr_architect` + `admin` only.
4. Jr. scoped by `project_team`; Client by `client_email`/`client_id`.
5. Every server action re-checks role server-side.

---

## HOW TO WORK

- Follow the build order in CLAUDE.md §15. One step at a time. After each: summarize, list files, state test status, then pause.
- Migrations first. Schema + RLS + generated columns + views before any UI.
- Generated columns are source of truth. Client math is preview only.
- Validation: one Zod schema per entity, shared client + server.
- Money: numeric(14,2), never float.
- Errors: friendly, specific. Never leak SQL.
- Commit: one feature per commit, imperative mood.

---

## DELIVER EACH MODULE WITH

- Migration(s) + RLS + views/triggers.
- Typed API routes / server actions with permission checks.
- UI (mobile-first) wired to real data.
- Positive + negative cases handled.
- Note on what to manually test for all 5 roles.

---

## CRITICAL BEHAVIORS

- **7-state BOQ machine:** draft → pending_sr_review → sr_approved → client_review → client_approved. Don't skip sr_approved.
- **BOQ type + mode:** every BOQ has a `boq_type` and `boq_mode` set at creation.
- **Dual descriptions:** `short_description` + `detailed_description` on items.
- **Section types:** each section has `section_type` driving calc path.
- **Approval history:** every status change writes to `approval_history`.
- **Activity log:** project/team/user/BOQ events write to `activity_log`.
- **Versioning:** frozen JSONB snapshot on submit, resubmit, client_approved.
- **Audit log:** trigger on boq_items UPDATE for rate/qty/gst.
- **Sr. edits don't loop back** — proceed forward, Jr. notified only.
- **Client revision:** overall note + per-item remarks → Jr. resubmits.
- **Negotiation:** post-submit, pre-deadline, contractor proposes → Sr. accepts/declines. Not a version.
- **Award L1:** atomic transaction — status + LOI PDF + emails. Tie → manual.
- **Aggregator:** any-status multi-select, live totals, PDF/Excel, DCA branding.
- **Autosave:** 30s, failure = warning without data loss.
- **Setup wizard:** first-run creates org + admin profile.
- **Settings:** Admin manages org name, currency, contact.

---

## START NOW

1. Confirm you have read `CLAUDE.md`.
2. Restate the build order (19 steps) back to me in one line per step.
3. Begin **Step 1: DB migrations + RLS + seed data.** Produce all tables (including `organization_settings`, `approval_history`, `activity_log`, `client_revision_requests`), the two masking views, generated columns, and seed data. Then pause.
