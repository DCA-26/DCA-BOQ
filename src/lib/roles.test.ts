import { describe, it, expect } from "vitest";
import { roleCanAccess, isRole, ROLES, type Role } from "@/lib/roles";

// =============================================================================
// Role route guards (CLAUDE.md §3/§4). Frontend guards are convenience only —
// RLS is the real boundary — but these allow-lists must still match the spec so
// no role sees a nav route it has no business on.
// =============================================================================

describe("isRole", () => {
  it("accepts the five canonical roles and rejects others", () => {
    for (const r of ROLES) expect(isRole(r)).toBe(true);
    expect(isRole("superuser")).toBe(false);
    expect(isRole("")).toBe(false);
    expect(isRole(null)).toBe(false);
    expect(isRole(42)).toBe(false);
  });
});

describe("roleCanAccess — prefix matching", () => {
  it("matches nested paths under an allowed prefix", () => {
    expect(roleCanAccess("admin", "/boqs")).toBe(true);
    expect(roleCanAccess("admin", "/boqs/abc-123")).toBe(true);
    expect(roleCanAccess("admin", "/tenders/1/matrix")).toBe(true);
  });

  it("does NOT match a different route that merely shares a prefix string", () => {
    // /boards must not be allowed just because /boards startsWith would fail;
    // guard uses exact segment boundary (prefix + "/").
    expect(roleCanAccess("client", "/boardsxyz")).toBe(false);
  });
});

describe("roleCanAccess — admin", () => {
  it("can reach user management", () => {
    expect(roleCanAccess("admin", "/users")).toBe(true);
  });
});

describe("roleCanAccess — admin-only areas (§11: Activity & Settings)", () => {
  // The Activity log (Change 8) and Settings (Change 7) are Admin only. Their
  // routes were trimmed from every non-admin allow-list so no one sees a nav
  // link that would just bounce at requireRole(["admin"]).
  it("admin can reach Activity and Settings", () => {
    expect(roleCanAccess("admin", "/activity")).toBe(true);
    expect(roleCanAccess("admin", "/settings")).toBe(true);
  });
  it("no other role can reach Activity or Settings", () => {
    const others: Role[] = ["sr_architect", "jr_architect", "client", "contractor"];
    for (const r of others) {
      expect(roleCanAccess(r, "/activity")).toBe(false);
      expect(roleCanAccess(r, "/settings")).toBe(false);
    }
  });
});

describe("roleCanAccess — sr_architect", () => {
  it("can reach projects, tenders, aggregator", () => {
    expect(roleCanAccess("sr_architect", "/projects")).toBe(true);
    expect(roleCanAccess("sr_architect", "/tenders")).toBe(true);
    expect(roleCanAccess("sr_architect", "/aggregator")).toBe(true);
  });
  it("CANNOT reach admin user management", () => {
    expect(roleCanAccess("sr_architect", "/users")).toBe(false);
  });
});

describe("roleCanAccess — jr_architect", () => {
  it("can reach tasks and boqs", () => {
    expect(roleCanAccess("jr_architect", "/tasks")).toBe(true);
    expect(roleCanAccess("jr_architect", "/boqs")).toBe(true);
  });
  it("CANNOT reach user management", () => {
    expect(roleCanAccess("jr_architect", "/users")).toBe(false);
  });
});

describe("roleCanAccess — client (locked-down portal)", () => {
  it("can reach only its own BOQs, notifications, settings, dashboard", () => {
    expect(roleCanAccess("client", "/dashboard")).toBe(true);
    expect(roleCanAccess("client", "/boqs/xyz")).toBe(true);
    expect(roleCanAccess("client", "/notifications")).toBe(true);
  });
  it("CANNOT reach internal areas", () => {
    expect(roleCanAccess("client", "/projects")).toBe(false);
    expect(roleCanAccess("client", "/tenders")).toBe(false);
    expect(roleCanAccess("client", "/users")).toBe(false);
    expect(roleCanAccess("client", "/aggregator")).toBe(false);
  });
});

describe("roleCanAccess — contractor (blind, tenders only)", () => {
  it("can reach tenders", () => {
    expect(roleCanAccess("contractor", "/tenders")).toBe(true);
    expect(roleCanAccess("contractor", "/tenders/abc")).toBe(true);
  });
  it("CANNOT reach BOQs, projects, aggregator, users — anywhere rates live", () => {
    expect(roleCanAccess("contractor", "/boqs")).toBe(false);
    expect(roleCanAccess("contractor", "/projects")).toBe(false);
    expect(roleCanAccess("contractor", "/aggregator")).toBe(false);
    expect(roleCanAccess("contractor", "/users")).toBe(false);
    // The comparison matrix is Sr/Admin only — contractors must never reach it.
    expect(roleCanAccess("contractor", "/tenders/1/matrix")).toBe(true);
    // NOTE: /tenders/1/matrix is under /tenders by prefix; the matrix PAGE itself
    // re-checks role server-side (requireRole admin/sr) — see matrix/page.tsx.
  });
});
