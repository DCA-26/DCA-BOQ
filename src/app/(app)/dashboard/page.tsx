import { requireAuth } from "@/lib/auth";
import { ROLE_LABELS } from "@/lib/roles";
import { formatDate } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { AdminDashboard } from "@/components/dashboard/admin-dashboard";
import { SrDashboard } from "@/components/dashboard/sr-dashboard";
import { JrDashboard } from "@/components/dashboard/jr-dashboard";
import { ClientDashboard } from "@/components/dashboard/client-dashboard";
import { ContractorDashboard } from "@/components/dashboard/contractor-dashboard";

export const metadata = { title: "Dashboard — DCA ERP" };

// Role-aware landing page (CLAUDE.md §9 + §11.15). Branches to the dashboard for
// the signed-in role; each section loads its own data through the RLS-scoped
// server client, so a role only ever sees its own slice of the system.
export default async function DashboardPage() {
  const { userId, profile } = await requireAuth();

  let body: React.ReactNode;
  switch (profile.role) {
    case "admin":
      body = <AdminDashboard />;
      break;
    case "sr_architect":
      body = <SrDashboard />;
      break;
    case "jr_architect":
      body = <JrDashboard userId={userId} />;
      break;
    case "client":
      body = <ClientDashboard />;
      break;
    case "contractor":
      body = <ContractorDashboard userId={userId} />;
      break;
    default:
      body = null;
  }

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-xl border bg-card px-5 py-6 shadow-sm sm:px-6">
        {/* Decorative brand glow — purely visual, hidden from assistive tech. */}
        <div
          aria-hidden
          className="pointer-events-none absolute -right-16 -top-20 h-52 w-52 rounded-full bg-primary/10 blur-2xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-24 right-28 h-44 w-44 rounded-full bg-amber-400/10 blur-2xl"
        />
        <div className="relative">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {formatDate(new Date())}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
            Welcome back, {profile.full_name.split(" ")[0]}
          </h1>
          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <Badge variant="secondary">{ROLE_LABELS[profile.role]}</Badge>
            <span className="truncate">{profile.email}</span>
          </div>
        </div>
      </div>
      {body}
    </div>
  );
}
