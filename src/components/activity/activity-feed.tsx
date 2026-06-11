import {
  Activity as ActivityIcon,
  CircleDot,
  FilePlus2,
  FolderPlus,
  Gavel,
  HandCoins,
  RefreshCw,
  Settings2,
  UserMinus,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { formatDate } from "@/lib/format";

// =============================================================================
// Activity feed (Change 8). Read-only render of activity_log — the org-wide
// audit trail, Admin only (CLAUDE.md §11). Color-coded action icons. Pure
// presentational; the page gates access and reads the rows.
// =============================================================================

export type ActivityEntry = {
  id: string;
  action: string;
  performedByName: string | null;
  details: string | null;
  createdAt: string;
};

// action → (label, icon, icon colour). Covers the §7 vocabulary; unknown actions
// degrade to a neutral dot.
const ACTION_META: Record<
  string,
  { label: string; icon: LucideIcon; tone: string }
> = {
  project_created: { label: "Project created", icon: FolderPlus, tone: "text-blue-500" },
  project_status_changed: { label: "Project status changed", icon: RefreshCw, tone: "text-amber-500" },
  team_member_added: { label: "Team member added", icon: UserPlus, tone: "text-emerald-500" },
  team_member_removed: { label: "Team member removed", icon: UserMinus, tone: "text-red-500" },
  user_created: { label: "User created", icon: UserPlus, tone: "text-emerald-500" },
  boq_created: { label: "BOQ created", icon: FilePlus2, tone: "text-indigo-500" },
  boq_status_changed: { label: "BOQ status changed", icon: RefreshCw, tone: "text-violet-500" },
  tender_created: { label: "Tender created", icon: Gavel, tone: "text-cyan-600" },
  bid_submitted: { label: "Bid submitted", icon: HandCoins, tone: "text-teal-600" },
  system_setup: { label: "System set up", icon: Settings2, tone: "text-slate-500" },
};

function meta(action: string) {
  return (
    ACTION_META[action] ?? {
      label: action.replace(/_/g, " "),
      icon: CircleDot,
      tone: "text-slate-400",
    }
  );
}

export function ActivityFeed({ entries }: { entries: ActivityEntry[] }) {
  if (entries.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-12 text-center text-muted-foreground">
        <ActivityIcon className="h-8 w-8 opacity-40" />
        <p className="text-sm">No activity recorded yet.</p>
      </div>
    );
  }

  return (
    <ul className="divide-y">
      {entries.map((e) => {
        const m = meta(e.action);
        const Icon = m.icon;
        return (
          <li key={e.id} className="flex items-start gap-3 py-3">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted">
              <Icon className={`h-4 w-4 ${m.tone}`} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <span className="text-sm font-medium">{m.label}</span>
                <span className="text-xs text-muted-foreground">
                  {formatDate(e.createdAt)}
                </span>
              </div>
              <div className="text-xs text-muted-foreground">
                {e.performedByName ?? "System"}
                {e.details ? ` · ${e.details}` : ""}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
