// Canonical role definitions and role-based routing config.
// Mirrors profiles.role in the database (see CLAUDE.md §3).

export const ROLES = [
  "admin",
  "sr_architect",
  "jr_architect",
  "client",
  "contractor",
] as const;

export type Role = (typeof ROLES)[number];

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Administrator",
  sr_architect: "Senior Architect",
  jr_architect: "Junior Architect",
  client: "Client",
  contractor: "Contractor",
};

// Where each role lands after login. Every role currently shares /dashboard,
// which renders role-specific content; kept as a map so role homes can diverge
// later without touching call sites.
export const ROLE_HOME: Record<Role, string> = {
  admin: "/dashboard",
  sr_architect: "/dashboard",
  jr_architect: "/dashboard",
  client: "/dashboard",
  contractor: "/dashboard",
};

// Top-level nav items each role is permitted to see (drives the sidebar in
// later steps and the route-guard allow-lists here). Path prefixes.
export const ROLE_ROUTES: Record<Role, string[]> = {
  admin: [
    "/dashboard", "/projects", "/boqs", "/library", "/tenders",
    "/negotiations", "/aggregator", "/activity", "/users", "/notifications",
    "/settings", "/profile",
  ],
  sr_architect: [
    "/dashboard", "/projects", "/boqs", "/library", "/tenders",
    "/negotiations", "/aggregator", "/notifications", "/profile",
  ],
  jr_architect: [
    "/dashboard", "/projects", "/boqs", "/library", "/tasks",
    "/tenders", "/aggregator", "/notifications", "/profile",
  ],
  client: ["/dashboard", "/boqs", "/notifications", "/profile"],
  contractor: ["/dashboard", "/tenders", "/notifications", "/profile"],
};

// True if a role may access a given pathname (prefix match).
export function roleCanAccess(role: Role, pathname: string): boolean {
  return ROLE_ROUTES[role].some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix + "/"),
  );
}
