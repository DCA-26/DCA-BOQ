import { requireAuth } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Notification } from "@/types/database";
import { NotificationsList } from "@/components/notifications/notifications-list";

export const metadata = { title: "Notifications — DCA ERP" };

// Notifications inbox (Step 16). Every role reaches this. RLS scopes the rows to
// the signed-in user (notifications_select using user_id = auth.uid()).
export default async function NotificationsPage() {
  await requireAuth();

  const supabase = createClient();
  const { data } = await supabase
    .from("notifications")
    .select(
      "id, user_id, type, title, message, reference_id, reference_type, is_read, email_sent, created_at",
    )
    .order("created_at", { ascending: false })
    .limit(100);

  const items = (data as Notification[] | null) ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Notifications</h1>
        <p className="text-muted-foreground">
          Updates on your BOQs, tenders, and bids.
        </p>
      </div>
      <NotificationsList items={items} />
    </div>
  );
}
