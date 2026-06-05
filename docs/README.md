# DCA Construction ERP — Documentation

Complete documentation set for the BOQ & Tender Management System.
**Company:** Design Consultant Architect (DCA)

---

## Reading order

| # | File | Purpose |
|---|---|---|
| 1 | `PRD.md` | Why we build it, scope, goals, success metrics |
| 2 | `SRS.md` | Formal functional (FR) + non-functional (NFR) requirements |
| 3 | `WORKFLOWS.md` | Every flow, positive and negative cases |
| 4 | `BUSINESS_RULES.md` | Calculations, state machines, edge logic |
| 5 | `DATA_MODEL.md` | Full schema, views, generated columns, ID formats |
| 6 | `RBAC.md` | Roles, permission matrix, field masking, scoping |
| 7 | `API_REFERENCE.md` | Endpoints, server actions, error codes |
| 8 | `UI_SPEC.md` | Screens, navigation, component states, formatting |
| 9 | `TEST_PLAN.md` | Verification matrix incl. security tests |
| 10 | `CLAUDE.md` | Build reference for Claude Code (repo root) |
| 11 | `CLAUDE_CODE_PROMPT.md` | Opening instruction for Claude Code |

---

## Quick facts

- **Stack:** Next.js 14, TypeScript, Tailwind + Shadcn/UI, Supabase (Auth/DB/RLS/Edge Functions).
- **Roles:** admin, sr_architect, jr_architect, client, contractor.
- **User management:** Admin = system-level accounts; Sr. Architect = project-level team assignment.
- **Core flow:** BOQ → Sr. approval → Client approval → Tender → Blind bidding → Negotiation → Comparison matrix → Award L1.
- **Golden rule:** RLS on every table; financial masking via DB views; server re-checks every mutation; contractors never see rates or rival bids.

---

## Where to put things in the repo

- `CLAUDE.md` → repo root.
- `CLAUDE_CODE_PROMPT.md` → paste as the first message to Claude Code.
- The rest → a `/docs` folder, committed.
