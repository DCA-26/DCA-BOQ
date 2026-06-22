import { requireAuth } from "@/lib/auth";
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

  const firstName = profile.full_name?.split(" ")[0] ?? "there";

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold tracking-tight text-foreground">
        Welcome back, {firstName}
      </h1>
      {body}
    </div>
  );
}
