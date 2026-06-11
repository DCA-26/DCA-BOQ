import {
  CheckCircle2,
  CircleDashed,
  FilePlus2,
  RotateCcw,
  Send,
  ThumbsUp,
  Undo2,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { formatDate } from "@/lib/format";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

// =============================================================================
// Approval timeline (Change 8). Read-only render of approval_history — one entry
// per BOQ status transition, newest first. Visible to anyone who can see the BOQ
// (RLS on approval_history already excludes contractors). Pure presentational.
// =============================================================================

export type ApprovalEntry = {
  id: string;
  action: string;
  performedByName: string | null;
  notes: string | null;
  versionNumber: number | null;
  createdAt: string;
};

// action → (label, icon, dot colour). Falls back gracefully for unknown actions.
const ACTION_META: Record<
  string,
  { label: string; icon: LucideIcon; tone: string }
> = {
  created: { label: "Created", icon: FilePlus2, tone: "text-slate-500" },
  submitted: { label: "Submitted for review", icon: Send, tone: "text-blue-500" },
  resubmitted: { label: "Resubmitted for review", icon: RotateCcw, tone: "text-blue-500" },
  sr_approved: { label: "Approved by Senior Architect", icon: CheckCircle2, tone: "text-violet-500" },
  sr_rejected: { label: "Sent back for changes", icon: XCircle, tone: "text-orange-500" },
  dispatched: { label: "Sent to client", icon: Send, tone: "text-amber-500" },
  client_approved: { label: "Approved by client", icon: ThumbsUp, tone: "text-emerald-600" },
  client_revision: { label: "Client requested a revision", icon: Undo2, tone: "text-red-500" },
};

function meta(action: string) {
  return (
    ACTION_META[action] ?? {
      label: action.replace(/_/g, " "),
      icon: CircleDashed,
      tone: "text-slate-400",
    }
  );
}

export function ApprovalTimeline({ entries }: { entries: ApprovalEntry[] }) {
  return (
    <Card>
      <CardHeader className="p-4">
        <CardTitle className="text-base">Approval history</CardTitle>
        <CardDescription>
          Every status change on this BOQ, with who made it and when.
        </CardDescription>
      </CardHeader>
      <CardContent className="p-4 pt-0">
        {entries.length === 0 ? (
          <p className="py-4 text-sm text-muted-foreground">
            No transitions recorded yet.
          </p>
        ) : (
          <ol className="relative space-y-4 border-l border-border pl-6">
            {entries.map((e) => {
              const m = meta(e.action);
              const Icon = m.icon;
              return (
                <li key={e.id} className="relative">
                  <span className="absolute -left-[31px] flex h-6 w-6 items-center justify-center rounded-full border bg-background">
                    <Icon className={`h-[14px] w-[14px] ${m.tone}`} />
                  </span>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <span className="text-sm font-medium">{m.label}</span>
                    <span className="text-xs text-muted-foreground">
                      {formatDate(e.createdAt)}
                    </span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {e.performedByName ?? "Someone"}
                    {e.versionNumber != null ? ` · v${e.versionNumber}` : ""}
                  </div>
                  {e.notes && (
                    <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground">
                      “{e.notes}”
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
