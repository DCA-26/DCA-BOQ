import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AggregationCreateDialog } from "@/components/aggregator/aggregation-create-dialog";

export const metadata = { title: "BOQ Aggregator — DCA ERP" };

type AggRow = {
  id: string;
  aggregation_name: string;
  created_at: string;
  project: { name: string; project_code: string | null } | null;
  items: { count: number }[] | null;
};

// BOQ Aggregator (Step 9). Internal tool — admin/sr/jr. Rows are RLS-scoped to
// projects the user can access.
export default async function AggregatorPage() {
  await requireRole(["admin", "sr_architect", "jr_architect"]);

  const supabase = createClient();

  const { data, error } = await supabase
    .from("boq_aggregations")
    .select(
      "id, aggregation_name, created_at, project:projects!project_id(name, project_code), items:boq_aggregation_items(count)",
    )
    .order("created_at", { ascending: false });

  const aggregations = (data as AggRow[] | null) ?? [];

  const { data: projectData } = await supabase
    .from("projects")
    .select("id, name, project_code")
    .order("name", { ascending: true });
  const projects = projectData ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">BOQ Aggregator</h1>
          <p className="text-muted-foreground">
            Combine BOQs into a single rolled-up estimate and export it.
          </p>
        </div>
        <AggregationCreateDialog projects={projects} />
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>
            Couldn&apos;t load aggregations. Please refresh the page.
          </AlertDescription>
        </Alert>
      )}

      {aggregations.length === 0 && !error ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            No aggregations yet. Click “New aggregation” to combine some BOQs.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {aggregations.map((a) => {
            const count = a.items?.[0]?.count ?? 0;
            return (
              <Link key={a.id} href={`/aggregator/${a.id}`} className="group">
                <Card className="h-full transition-colors group-hover:border-foreground/30">
                  <CardHeader>
                    <CardTitle className="truncate text-base">
                      {a.aggregation_name}
                    </CardTitle>
                    <CardDescription className="truncate">
                      {a.project?.name ?? "—"}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-1 text-sm text-muted-foreground">
                    <div>{count} BOQ(s) included</div>
                    <div className="text-xs">
                      Created {formatDate(a.created_at)}
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
