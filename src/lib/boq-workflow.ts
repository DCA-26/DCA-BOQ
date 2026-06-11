import type { Role } from "@/lib/roles";
import type { BoqStatus } from "@/lib/validations/boq";

// =============================================================================
// Canonical BOQ state machine (CLAUDE.md §9) as a pure, declarative table.
//
// This is the single source of truth for WHICH transitions exist and WHO may
// perform them. The server actions (workflow-actions.ts internal half,
// client-actions.ts client half) enforce these exact rules at runtime — re-
// checking the caller's role AND the exact source status before every update,
// with RLS as the real boundary underneath. Keeping the rules here as data lets
// us unit-test the machine (workflow.test.ts) without a database, and gives the
// UI one place to ask "what can this role do from here?".
//
// The 7 states (lifecycle order):
//   draft → pending_sr_review → sr_approved → client_review → client_approved
// with two revision loops back to pending_sr_review:
//   pending_sr_review → revision_required  (Sr sends back)
//   client_review     → client_revision    (client asks for changes)
// `sr_approved` is a SACRED explicit step — approval and dispatch are separate
// (CLAUDE.md §9, §16). After `client_approved` the BOQ is immutable.
// =============================================================================

export type BoqAction =
  | "submit" // draft → pending_sr_review
  | "resubmit" // revision_required | client_revision → pending_sr_review
  | "sr_approve" // pending_sr_review → sr_approved
  | "sr_request_revision" // pending_sr_review → revision_required
  | "dispatch" // sr_approved → client_review
  | "client_approve" // client_review → client_approved
  | "client_request_revision"; // client_review → client_revision

export type BoqTransition = {
  action: BoqAction;
  from: BoqStatus;
  to: BoqStatus;
  roles: readonly Role[];
};

// Internal authors who may (re)submit a BOQ for review (CLAUDE.md §3, §9).
const AUTHORS: readonly Role[] = ["admin", "sr_architect", "jr_architect"];
// Reviewers who may approve / send back / dispatch (Sr + Admin).
const REVIEWERS: readonly Role[] = ["admin", "sr_architect"];
// The email-matched client acts only in the client portal.
const CLIENTS: readonly Role[] = ["client"];

// Note: contractors appear in NO transition — they never touch a BOQ's state.
export const BOQ_TRANSITIONS: readonly BoqTransition[] = [
  { action: "submit", from: "draft", to: "pending_sr_review", roles: AUTHORS },
  { action: "resubmit", from: "revision_required", to: "pending_sr_review", roles: AUTHORS },
  { action: "resubmit", from: "client_revision", to: "pending_sr_review", roles: AUTHORS },
  { action: "sr_approve", from: "pending_sr_review", to: "sr_approved", roles: REVIEWERS },
  { action: "sr_request_revision", from: "pending_sr_review", to: "revision_required", roles: REVIEWERS },
  { action: "dispatch", from: "sr_approved", to: "client_review", roles: REVIEWERS },
  { action: "client_approve", from: "client_review", to: "client_approved", roles: CLIENTS },
  { action: "client_request_revision", from: "client_review", to: "client_revision", roles: CLIENTS },
];

// `client_approved` is terminal — the BOQ is locked; only "Raise Tender" unlocks
// (a separate module, not a status change). No outgoing transitions.
export function isTerminal(status: BoqStatus): boolean {
  return status === "client_approved";
}

// True if `role` may move a BOQ from `from` to `to`. Exact-match on the table —
// anything not listed (skipping `sr_approved`, going backwards, wrong role) is
// false by construction.
export function canTransition(role: Role, from: BoqStatus, to: BoqStatus): boolean {
  return BOQ_TRANSITIONS.some(
    (t) => t.from === from && t.to === to && t.roles.includes(role),
  );
}

// Every transition `role` may perform from `from` (drives action buttons).
export function allowedTransitions(role: Role, from: BoqStatus): BoqTransition[] {
  return BOQ_TRANSITIONS.filter(
    (t) => t.from === from && t.roles.includes(role),
  );
}
