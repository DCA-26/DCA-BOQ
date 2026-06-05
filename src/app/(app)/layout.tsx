import { requireAuth } from "@/lib/auth";
import { AppShell } from "@/components/layout/app-shell";

// Authenticated pages are per-user and session-dependent — never statically
// cache them. Applies to every route nested under this layout.
export const dynamic = "force-dynamic";

// Guard for ALL authenticated pages. requireAuth() redirects unauthenticated,
// orphaned, or deactivated users before any child renders. This is the real
// server-side boundary — middleware only does the coarse logged-in/out check.
export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { profile } = await requireAuth();
  return <AppShell profile={profile}>{children}</AppShell>;
}
