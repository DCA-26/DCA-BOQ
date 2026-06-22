import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  BOQ_STATUS_LABELS,
  BOQ_TYPE_LABELS,
  BOQ_MODE_LABELS,
  type BoqStatus,
  type BoqType,
  type BoqMode,
} from "@/lib/validations/boq";
import type {
  Boq,
  BoqItem,
  BoqSection,
  BoqVersion,
  MaterialLibraryItem,
} from "@/types/database";
import { Badge } from "@/components/ui/badge";
import { BoqEditor } from "@/components/boqs/boq-editor";
import { BoqDetailLayout } from "@/components/boqs/boq-detail-layout";
import { BoqWorkflow } from "@/components/boqs/boq-workflow";
import { ClientBoqView } from "@/components/boqs/client-boq-view";
import { BoqDeleteButton } from "@/components/boqs/boq-delete-button";
import {
  BoqVersionHistory,
  type VersionView,
} from "@/components/boqs/boq-version-history";
import {
  ApprovalTimeline,
  type ApprovalEntry,
} from "@/components/boqs/approval-timeline";
import type { ApprovalHistory } from "@/types/database";

type BadgeVariant = "default" | "secondary" | "success" | "muted" | "destructive";

const STATUS_VARIANT: Record<BoqStatus, BadgeVariant> = {
  draft: "muted",
  pending_sr_review: "destructive",
  revision_required: "destructive",
  sr_approved: "default",
  client_review: "default",
  client_revision: "destructive",
  client_approved: "success",
};

export default async function BoqEditorPage({
  params,
}: {
  params: { id: string };
}) {
  const { userId, profile } = await requireRole([
    "admin",
    "sr_architect",
    "jr_architect",
    "client",
  ]);

  const supabase = createClient();

  let boqQuery = supabase
    .from("boqs")
    .select("*, project:projects!project_id(name, project_code)")
    .eq("id", params.id);
  if (profile.role === "jr_architect") boqQuery = boqQuery.eq("created_by", userId);

  const { data: boqData } = await boqQuery.maybeSingle();

  // RLS scopes visibility — no row means no access (or it doesn't exist). For a
  // client this also means the BOQ isn't in a status they're allowed to see
  // (only client_review / client_revision / client_approved).
  if (!boqData) notFound();

  const boq = boqData as Boq & {
    project: { name: string; project_code: string | null } | null;
  };
  const status = boq.status as BoqStatus;

  // ---- Client portal: clean read-only view + approve / request revision -----
  if (profile.role === "client") {
    const [{ data: sectionData }, { data: itemData }, { data: remarkData }] =
      await Promise.all([
        supabase
          .from("boq_sections")
          .select("*")
          .eq("boq_id", boq.id)
          .order("display_order", { ascending: true }),
        supabase
          .from("boq_items")
          .select("*")
          .eq("boq_id", boq.id)
          .order("display_order", { ascending: true }),
        supabase
          .from("boq_item_remarks")
          .select("boq_item_id, remark_text, created_at")
          .eq("boq_id", boq.id)
          .order("created_at", { ascending: false }),
      ]);

    // Most recent remark per item (rows are ordered newest-first).
    const existingRemarks: Record<string, string> = {};
    for (const r of (remarkData as
      | { boq_item_id: string; remark_text: string }[]
      | null) ?? []) {
      if (!(r.boq_item_id in existingRemarks)) {
        existingRemarks[r.boq_item_id] = r.remark_text;
      }
    }

    return (
      <ClientBoqView
        boq={{
          id: boq.id,
          boq_number: boq.boq_number,
          title: boq.title,
          description: boq.description,
          status,
          client_name: boq.client_name,
          dispatch_date: boq.dispatch_date,
          validity_days: boq.validity_days,
          subtotal: boq.subtotal,
          total_gst: boq.total_gst,
          grand_total: boq.grand_total,
          terms_conditions: boq.terms_conditions,
          client_revision_note: boq.client_revision_note,
        }}
        projectName={boq.project?.name ?? null}
        sections={(sectionData as BoqSection[] | null) ?? []}
        items={(itemData as BoqItem[] | null) ?? []}
        existingRemarks={existingRemarks}
      />
    );
  }

  // Editable while drafting or while a revision is in the author's hands; every
  // other status is read-only (CLAUDE.md §9 state machine).
  const canEdit =
    status === "draft" ||
    status === "revision_required" ||
    status === "client_revision";

  const [{ data: sectionData }, { data: itemData }] = await Promise.all([
    supabase
      .from("boq_sections")
      .select("*")
      .eq("boq_id", boq.id)
      .order("display_order", { ascending: true }),
    supabase
      .from("boq_items")
      .select("*")
      .eq("boq_id", boq.id)
      .order("display_order", { ascending: true }),
  ]);

  // Library items for the import picker (active only). Only needed when editable.
  let libraryItems: MaterialLibraryItem[] = [];
  if (canEdit) {
    const { data: lib } = await supabase
      .from("material_library")
      .select("*")
      .eq("is_active", true)
      .order("item_name", { ascending: true });
    libraryItems = (lib as MaterialLibraryItem[] | null) ?? [];
  }

  // Latest internal note — surfaced while the BOQ is in revision_required so the
  // author sees the Sr's reason before resubmitting.
  let latestNote: string | null = null;
  if (status === "revision_required") {
    const { data: noteRow } = await supabase
      .from("boq_revision_notes")
      .select("note_text")
      .eq("boq_id", boq.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    latestNote = (noteRow as { note_text: string } | null)?.note_text ?? null;
  }

  // Version history (Step 16): frozen snapshots + revision notes. Internal only
  // (boq_versions RLS = is_internal AND project access). Read-only.
  const [{ data: versionRows }, { data: noteRows }] = await Promise.all([
    supabase
      .from("boq_versions")
      .select(
        "version_number, status_at_snapshot, created_at, triggered_by, snapshot",
      )
      .eq("boq_id", boq.id)
      .order("version_number", { ascending: false }),
    supabase
      .from("boq_revision_notes")
      .select("version_number, note_text, created_at")
      .eq("boq_id", boq.id)
      .order("created_at", { ascending: false }),
  ]);

  const versionsRaw =
    (versionRows as
      | Pick<
          BoqVersion,
          "version_number" | "status_at_snapshot" | "created_at" | "triggered_by" | "snapshot"
        >[]
      | null) ?? [];

  // Latest revision note per version number.
  const noteByVersion = new Map<number, string>();
  for (const n of (noteRows as
    | { version_number: number | null; note_text: string }[]
    | null) ?? []) {
    if (n.version_number != null && !noteByVersion.has(n.version_number)) {
      noteByVersion.set(n.version_number, n.note_text);
    }
  }

  // Resolve who triggered each snapshot (internal can read profiles).
  const triggeredByName = new Map<string, string>();
  const triggererIds = [
    ...new Set(versionsRaw.map((v) => v.triggered_by).filter((x): x is string => !!x)),
  ];
  if (triggererIds.length > 0) {
    const { data: people } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", triggererIds);
    for (const p of (people as { id: string; full_name: string }[] | null) ?? []) {
      triggeredByName.set(p.id, p.full_name);
    }
  }

  const versions: VersionView[] = versionsRaw.map((v) => ({
    versionNumber: v.version_number,
    statusAtSnapshot: v.status_at_snapshot,
    createdAt: v.created_at,
    triggeredByName: v.triggered_by ? triggeredByName.get(v.triggered_by) ?? null : null,
    note: noteByVersion.get(v.version_number) ?? null,
    snapshot: v.snapshot,
  }));

  // Approval-panel timeline (Change 8): every status transition, newest first.
  // RLS on approval_history mirrors BOQ access, so contractors never reach here.
  const { data: approvalRows } = await supabase
    .from("approval_history")
    .select(
      "id, action, performed_by_name, notes, version_number, created_at",
    )
    .eq("boq_id", boq.id)
    .order("created_at", { ascending: false });

  const approvalEntries: ApprovalEntry[] = (
    (approvalRows as
      | Pick<
          ApprovalHistory,
          "id" | "action" | "performed_by_name" | "notes" | "version_number" | "created_at"
        >[]
      | null) ?? []
  ).map((r) => ({
    id: r.id,
    action: r.action,
    performedByName: r.performed_by_name,
    notes: r.notes,
    versionNumber: r.version_number,
    createdAt: r.created_at,
  }));

  return (
    <div className="space-y-4">
      <Link
        href="/boqs"
        className="text-sm text-muted-foreground hover:text-foreground"
      >
        ← Back to BOQs
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold tracking-tight">{boq.title}</h1>
            <Badge variant={STATUS_VARIANT[status]}>
              {BOQ_STATUS_LABELS[status]}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            <span className="font-mono">{boq.boq_number ?? "—"}</span>
            {boq.project?.name ? ` · ${boq.project.name}` : ""}
            {boq.boq_type
              ? ` · ${BOQ_TYPE_LABELS[boq.boq_type as BoqType]}`
              : ""}
            {boq.boq_mode
              ? ` · ${BOQ_MODE_LABELS[boq.boq_mode as BoqMode]}`
              : ""}
          </p>
        </div>
        {status === "draft" && (
          <BoqDeleteButton boqId={boq.id} boqTitle={boq.title} />
        )}
      </div>

      {!canEdit && (
        <div className="rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          This BOQ is {BOQ_STATUS_LABELS[status].toLowerCase()} and is read-only.
        </div>
      )}

      <BoqDetailLayout
        hasPanels
        editor={
          <BoqEditor
            boq={boq}
            initialSections={(sectionData as BoqSection[] | null) ?? []}
            initialItems={(itemData as BoqItem[] | null) ?? []}
            libraryItems={libraryItems}
            canEdit={canEdit}
          />
        }
        panels={
          <>
            <BoqWorkflow
              boq={{
                id: boq.id,
                status,
                client_name: boq.client_name,
                client_email: boq.client_email,
                validity_days: boq.validity_days,
                revision_count: boq.revision_count,
                dispatch_date: boq.dispatch_date,
                client_revision_note: boq.client_revision_note,
              }}
              role={profile.role}
              latestNote={latestNote}
            />

            {approvalEntries.length > 0 && (
              <ApprovalTimeline entries={approvalEntries} />
            )}

            {versions.length > 0 && <BoqVersionHistory versions={versions} />}
          </>
        }
      />
    </div>
  );
}
