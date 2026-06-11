import { describe, it, expect } from "vitest";
import {
  BOQ_TRANSITIONS,
  canTransition,
  allowedTransitions,
  isTerminal,
} from "@/lib/boq-workflow";
import { BOQ_STATUSES, type BoqStatus } from "@/lib/validations/boq";
import { ROLES, type Role } from "@/lib/roles";

// =============================================================================
// BOQ 7-state machine (CLAUDE.md §9). The server actions enforce these rules at
// runtime; this verifies the canonical table is exactly the spec — the right
// transitions exist, no others do, and each is gated to the right role. The
// sacred rule (don't skip `sr_approved`) and the contractor lockout are pinned.
// =============================================================================

describe("the canonical table covers only real statuses", () => {
  it("every from/to is one of the 7 states", () => {
    for (const t of BOQ_TRANSITIONS) {
      expect(BOQ_STATUSES).toContain(t.from);
      expect(BOQ_STATUSES).toContain(t.to);
    }
  });
  it("every transition is gated to at least one valid role", () => {
    for (const t of BOQ_TRANSITIONS) {
      expect(t.roles.length).toBeGreaterThan(0);
      for (const r of t.roles) expect(ROLES).toContain(r);
    }
  });
});

describe("happy path — full lifecycle to client_approved", () => {
  it("draft → pending_sr_review (author submits)", () => {
    expect(canTransition("jr_architect", "draft", "pending_sr_review")).toBe(true);
    expect(canTransition("sr_architect", "draft", "pending_sr_review")).toBe(true);
    expect(canTransition("admin", "draft", "pending_sr_review")).toBe(true);
  });
  it("pending_sr_review → sr_approved (Sr approves internally)", () => {
    expect(canTransition("sr_architect", "pending_sr_review", "sr_approved")).toBe(true);
    expect(canTransition("admin", "pending_sr_review", "sr_approved")).toBe(true);
  });
  it("sr_approved → client_review (Sr dispatches as a separate step)", () => {
    expect(canTransition("sr_architect", "sr_approved", "client_review")).toBe(true);
  });
  it("client_review → client_approved (client approves)", () => {
    expect(canTransition("client", "client_review", "client_approved")).toBe(true);
  });
});

describe("revision loops both return to pending_sr_review", () => {
  it("Sr sends back: pending_sr_review → revision_required", () => {
    expect(canTransition("sr_architect", "pending_sr_review", "revision_required")).toBe(true);
  });
  it("author resubmits from revision_required → pending_sr_review", () => {
    expect(canTransition("jr_architect", "revision_required", "pending_sr_review")).toBe(true);
  });
  it("client asks for changes: client_review → client_revision", () => {
    expect(canTransition("client", "client_review", "client_revision")).toBe(true);
  });
  it("author resubmits from client_revision → pending_sr_review", () => {
    expect(canTransition("jr_architect", "client_revision", "pending_sr_review")).toBe(true);
  });
});

describe("the sacred rule — sr_approved is never skipped", () => {
  it("draft cannot jump straight to client_review or client_approved", () => {
    for (const r of ROLES) {
      expect(canTransition(r, "draft", "client_review")).toBe(false);
      expect(canTransition(r, "draft", "client_approved")).toBe(false);
    }
  });
  it("pending_sr_review cannot jump straight to client_review", () => {
    for (const r of ROLES) {
      expect(canTransition(r, "pending_sr_review", "client_review")).toBe(false);
    }
  });
});

describe("role gating", () => {
  it("a jr_architect cannot approve, send back, or dispatch", () => {
    expect(canTransition("jr_architect", "pending_sr_review", "sr_approved")).toBe(false);
    expect(canTransition("jr_architect", "pending_sr_review", "revision_required")).toBe(false);
    expect(canTransition("jr_architect", "sr_approved", "client_review")).toBe(false);
  });
  it("only the client can approve or request a client revision", () => {
    for (const r of ["admin", "sr_architect", "jr_architect", "contractor"] as Role[]) {
      expect(canTransition(r, "client_review", "client_approved")).toBe(false);
      expect(canTransition(r, "client_review", "client_revision")).toBe(false);
    }
  });
  it("a client cannot perform any internal transition", () => {
    expect(canTransition("client", "draft", "pending_sr_review")).toBe(false);
    expect(canTransition("client", "pending_sr_review", "sr_approved")).toBe(false);
    expect(canTransition("client", "sr_approved", "client_review")).toBe(false);
  });
  it("a contractor can perform NO transition at all (never touches a BOQ)", () => {
    for (const t of BOQ_TRANSITIONS) {
      expect(canTransition("contractor", t.from, t.to)).toBe(false);
    }
  });
});

describe("client_approved is terminal / immutable", () => {
  it("isTerminal flags only client_approved", () => {
    for (const s of BOQ_STATUSES) {
      expect(isTerminal(s)).toBe(s === "client_approved");
    }
  });
  it("no role has any outgoing transition from client_approved", () => {
    for (const r of ROLES) {
      for (const to of BOQ_STATUSES) {
        expect(canTransition(r, "client_approved", to)).toBe(false);
      }
    }
    expect(BOQ_TRANSITIONS.some((t) => t.from === "client_approved")).toBe(false);
  });
});

describe("no self-loops or backwards jumps", () => {
  it("no transition keeps the same status", () => {
    for (const t of BOQ_TRANSITIONS) expect(t.from).not.toBe(t.to);
  });
  it("cannot move backwards out of an approved/dispatched state", () => {
    for (const r of ROLES) {
      expect(canTransition(r, "sr_approved", "draft")).toBe(false);
      expect(canTransition(r, "sr_approved", "pending_sr_review")).toBe(false);
      expect(canTransition(r, "client_review", "sr_approved")).toBe(false);
    }
  });
});

describe("allowedTransitions (drives the action UI)", () => {
  it("a reviewer at pending_sr_review can approve OR send back (two options)", () => {
    const opts = allowedTransitions("sr_architect", "pending_sr_review");
    const targets = opts.map((t) => t.to).sort();
    expect(targets).toEqual(["revision_required", "sr_approved"]);
  });
  it("a jr_architect at pending_sr_review has no actions (it's with the Sr)", () => {
    expect(allowedTransitions("jr_architect", "pending_sr_review")).toHaveLength(0);
  });
  it("a client at client_review can approve OR request a revision", () => {
    const targets = allowedTransitions("client", "client_review")
      .map((t) => t.to)
      .sort();
    expect(targets).toEqual(["client_approved", "client_revision"]);
  });
  it("nobody has actions from the terminal state", () => {
    for (const r of ROLES) {
      expect(allowedTransitions(r, "client_approved" as BoqStatus)).toHaveLength(0);
    }
  });
});
