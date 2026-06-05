import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABELS, type Role } from "@/lib/roles";
import { formatDate } from "@/lib/format";
import type { Profile } from "@/types/database";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { UserFormDialog } from "@/components/users/user-form-dialog";
import { ActiveToggle } from "@/components/users/active-toggle";

export const metadata = { title: "Users — DCA ERP" };

// System-level user management. Admin ONLY (CLAUDE.md §3). The page guard plus
// every server action re-check the role server-side; this is not just UI hiding.
export default async function UsersPage() {
  const { userId } = await requireRole(["admin"]);

  const supabase = createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .order("created_at", { ascending: true });

  const users = (data as Profile[] | null) ?? [];
  const activeCount = users.filter((u) => u.is_active).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Users</h1>
          <p className="text-muted-foreground">
            Create and manage every account in the system.
          </p>
        </div>
        <UserFormDialog mode="create" />
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>
            Couldn&apos;t load users. Please refresh the page.
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            All users{" "}
            <span className="text-sm font-normal text-muted-foreground">
              ({users.length} total · {activeCount} active)
            </span>
          </CardTitle>
          <CardDescription>
            Accounts are never deleted — deactivate to revoke access. A
            deactivated user is signed out on their next request.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {/* Desktop table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="px-6 py-3 font-medium">Name</th>
                  <th className="px-6 py-3 font-medium">Email</th>
                  <th className="px-6 py-3 font-medium">Role</th>
                  <th className="px-6 py-3 font-medium">Status</th>
                  <th className="px-6 py-3 font-medium">Added</th>
                  <th className="px-6 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const isSelf = u.id === userId;
                  return (
                    <tr key={u.id} className="border-b last:border-0">
                      <td className="px-6 py-3">
                        <div className="font-medium">{u.full_name}</div>
                        {u.company_name && (
                          <div className="text-xs text-muted-foreground">
                            {u.company_name}
                          </div>
                        )}
                      </td>
                      <td className="px-6 py-3 text-muted-foreground">
                        {u.email}
                      </td>
                      <td className="px-6 py-3">
                        <Badge variant="secondary">
                          {ROLE_LABELS[u.role as Role]}
                        </Badge>
                      </td>
                      <td className="px-6 py-3">
                        {u.is_active ? (
                          <Badge variant="success">Active</Badge>
                        ) : (
                          <Badge variant="muted">Deactivated</Badge>
                        )}
                      </td>
                      <td className="px-6 py-3 text-muted-foreground">
                        {formatDate(u.created_at)}
                      </td>
                      <td className="px-6 py-3">
                        <div className="flex items-center justify-end gap-2">
                          <UserFormDialog
                            mode="edit"
                            user={u}
                            isSelf={isSelf}
                          />
                          <ActiveToggle
                            id={u.id}
                            isActive={u.is_active}
                            isSelf={isSelf}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <ul className="divide-y md:hidden">
            {users.map((u) => {
              const isSelf = u.id === userId;
              return (
                <li key={u.id} className="space-y-3 px-4 py-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-medium">{u.full_name}</div>
                      <div className="text-sm text-muted-foreground">
                        {u.email}
                      </div>
                      {u.company_name && (
                        <div className="text-xs text-muted-foreground">
                          {u.company_name}
                        </div>
                      )}
                    </div>
                    {u.is_active ? (
                      <Badge variant="success">Active</Badge>
                    ) : (
                      <Badge variant="muted">Deactivated</Badge>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="secondary">
                      {ROLE_LABELS[u.role as Role]}
                    </Badge>
                    <div className="flex items-center gap-2">
                      <UserFormDialog mode="edit" user={u} isSelf={isSelf} />
                      <ActiveToggle
                        id={u.id}
                        isActive={u.is_active}
                        isSelf={isSelf}
                      />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          {users.length === 0 && !error && (
            <p className="px-6 py-10 text-center text-sm text-muted-foreground">
              No users yet. Click &ldquo;Add user&rdquo; to create the first
              account.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
