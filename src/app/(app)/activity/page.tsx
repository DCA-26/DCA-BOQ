import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ActivityFeed, type ActivityEntry } from "@/components/activity/activity-feed";
import type { ActivityLog } from "@/types/database";

export const metadata = { title: "Activity — DCA ERP" };

// Org-wide activity log — Admin ONLY (CLAUDE.md §11). The page guard plus the
// activity_log RLS select policy (is_admin()) both gate access. Most recent
// first; capped so the feed stays light.
export default async function ActivityPage() {
  await requireRole(["admin"]);

  const supabase = createClient();
  const { data, error } = await supabase
    .from("activity_log")
    .select("id, action, performed_by_name, details, created_at")
    .order("created_at", { ascending: false })
    .limit(200);

  const entries: ActivityEntry[] = (
    (data as
      | Pick<ActivityLog, "id" | "action" | "performed_by_name" | "details" | "created_at">[]
      | null) ?? []
  ).map((r) => ({
    id: r.id,
    action: r.action,
    performedByName: r.performed_by_name,
    details: r.details,
    createdAt: r.created_at,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Activity</h1>
        <p className="text-muted-foreground">
          A record of changes across the organization.
        </p>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>
            Couldn&apos;t load the activity log. Please refresh the page.
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Recent activity</CardTitle>
          <CardDescription>
            Showing the {entries.length} most recent event
            {entries.length === 1 ? "" : "s"}.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ActivityFeed entries={entries} />
        </CardContent>
      </Card>
    </div>
  );
}
