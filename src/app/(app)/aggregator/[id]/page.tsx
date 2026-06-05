import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { type BoqStatus } from "@/lib/validations/boq";
import {
  AggregationEditor,
  type AggBoq,
} from "@/components/aggregator/aggregation-editor";

export const metadata = { title: "Aggregation — DCA ERP" };

// Aggregation editor (Step 9). Internal only; RLS scopes the row — no access
// means notFound(). Shows every BOQ in the aggregation's project with a
// checkbox, live combined totals, and Excel/PDF export.
export default async function AggregationPage({
  params,
}: {
  params: { id: string };
}) {
  await requireRole(["admin", "sr_architect", "jr_architect"]);

  const supabase = createClient();

  const { data: aggData } = await supabase
    .from("boq_aggregations")
    .select(
      "id, aggregation_name, project_id, project:projects!project_id(name)",
    )
    .eq("id", params.id)
    .maybeSingle();

  if (!aggData) notFound();

  // The embed is inferred as an array by supabase-js (no typed schema); it is
  // a to-one relation, so we narrow through unknown.
  const agg = aggData as unknown as {
    id: string;
    aggregation_name: string;
    project_id: string;
    project: { name: string } | null;
  };

  const [{ data: boqRows }, { data: memberRows }] = await Promise.all([
    supabase
      .from("boqs")
      .select("id, boq_number, title, status, subtotal, total_gst, grand_total")
      .eq("project_id", agg.project_id)
      .order("updated_at", { ascending: false }),
    supabase
      .from("boq_aggregation_items")
      .select("boq_id, included")
      .eq("aggregation_id", agg.id)
      .eq("included", true),
  ]);

  const boqs = ((boqRows as
    | (Omit<AggBoq, "status"> & { status: string })[]
    | null) ?? []).map((b) => ({ ...b, status: b.status as BoqStatus }));

  const initialSelected = ((memberRows as { boq_id: string | null }[] | null) ?? [])
    .map((r) => r.boq_id)
    .filter((id): id is string => !!id);

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/aggregator"
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          ← Back to aggregator
        </Link>
      </div>

      <AggregationEditor
        aggregation={{
          id: agg.id,
          aggregation_name: agg.aggregation_name,
          project_id: agg.project_id,
        }}
        projectName={agg.project?.name ?? null}
        boqs={boqs}
        initialSelected={initialSelected}
      />
    </div>
  );
}
