# DCA Construction ERP — Documentation (Final)

**Company:** Design Consultant Architect (DCA)
**Version:** 2.0 — merged Base44 prototype + original spec + all brainstorming decisions

---

## What changed in v2.0 (this version)

- **BOQ status is now 7 states** (was 5): added `sr_approved` intermediate + `client_revision` separate from `revision_required`.
- **BOQ-level `boq_type`** (9 types) and **`boq_mode`** (3 modes) added.
- **Dual item descriptions**: `short_description` + `detailed_description`.
- **`approval_history`** replaces old revision notes — tracks every transition.
- **`activity_log`** tracks system-wide events (Admin-only view).
- **`organization_settings`** + first-run **setup wizard**.
- **`client_revision_requests`** for structured revision tracking.
- **Project types** (6) and statuses now include `draft` and `cancelled`.
- **GST** expanded to full Indian slabs: 0/5/9/12/18/28.
- **18 unit options** enumerated.
- Rate field standardized as `architect_rate`.

---

## Reading order

| # | File | Purpose |
|---|---|---|
| 1 | `PRD.md` | Why, scope, goals, success metrics |
| 2 | `SRS.md` | Formal functional (FR) + non-functional (NFR) requirements |
| 3 | `WORKFLOWS.md` | Every flow — positive and negative cases |
| 4 | `BUSINESS_RULES.md` | Calculations, 7-state machine, versions vs amendments |
| 5 | `DATA_MODEL.md` | Full schema, views, generated columns, enums |
| 6 | `RBAC.md` | Roles, permission matrix, field masking, scoping |
| 7 | `API_REFERENCE.md` | Endpoints, server actions, error codes |
| 8 | `UI_SPEC.md` | Screens, navigation, component states, formatting |
| 9 | `TEST_PLAN.md` | Security tests + per-module + E2E journeys |
| 10 | `CLAUDE.md` | Build reference for Claude Code (repo root) |
| 11 | `CLAUDE_CODE_PROMPT.md` | Opening instruction for Claude Code |

---

## Where to put things in the repo

- `CLAUDE.md` → repo root
- `CLAUDE_CODE_PROMPT.md` → paste as first message to Claude Code
- Everything else → `/docs` folder, committed

---

## Quick facts

- **Stack:** Next.js 14, TypeScript, Tailwind + Shadcn/UI, Supabase
- **Roles:** admin, sr_architect, jr_architect, client, contractor
- **User management:** Admin = system-level accounts; Sr. Architect = project-level team
- **BOQ states:** draft → pending_sr_review → sr_approved → client_review → client_approved (+ revision_required, client_revision)
- **Build steps:** 19 (was 17; added setup wizard and settings)
- **Golden rule:** RLS on every table; masking via views; server re-checks every mutation; contractors never see rates or rival bids
