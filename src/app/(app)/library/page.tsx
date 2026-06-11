import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatINR } from "@/lib/format";
import { LIBRARY_CATEGORIES } from "@/lib/validations/library";
import type { MaterialLibraryItem } from "@/types/database";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { LibraryFormDialog } from "@/components/library/library-form-dialog";
import { LibraryActiveToggle } from "@/components/library/library-active-toggle";
import { LibraryImportDialog } from "@/components/library/library-import-dialog";

export const metadata = { title: "BOQ Library — DCA ERP" };

type SearchParams = {
  q?: string;
  category?: string;
  inactive?: string;
};

// Material Library. Visible to all internal staff (Admin/Sr/Jr). Add/edit and
// soft-delete are Admin + Sr only — Jr. Architect is read-only (CLAUDE.md §3,§5).
// RLS is the boundary; the page guard and server actions re-check the role too.
export default async function LibraryPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const { profile } = await requireRole([
    "admin",
    "sr_architect",
    "jr_architect",
  ]);
  const canManage = profile.role === "admin" || profile.role === "sr_architect";

  const q = (searchParams.q ?? "").trim();
  const category =
    searchParams.category &&
    (LIBRARY_CATEGORIES as readonly string[]).includes(searchParams.category)
      ? searchParams.category
      : "";
  const showInactive = searchParams.inactive === "1";

  const supabase = createClient();
  let query = supabase
    .from("material_library")
    .select("*")
    .order("category", { ascending: true })
    .order("item_name", { ascending: true });

  if (!showInactive) query = query.eq("is_active", true);
  if (category) query = query.eq("category", category);
  if (q) {
    // Strip PostgREST filter meta-chars so the search term can't break the
    // .or() expression; ilike still matches substrings.
    const safe = q.replace(/[%,()*]/g, " ").trim();
    if (safe) {
      query = query.or(
        `item_name.ilike.%${safe}%,item_code.ilike.%${safe}%,sub_category.ilike.%${safe}%`,
      );
    }
  }

  const { data, error } = await query;
  const items = (data as MaterialLibraryItem[] | null) ?? [];
  const activeCount = items.filter((i) => i.is_active).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">BOQ Library</h1>
          <p className="text-muted-foreground">
            {canManage
              ? "Reusable materials and rates. Add, edit, or deactivate items."
              : "Reusable materials and rates. View only."}
          </p>
        </div>
        {canManage && (
          <div className="flex items-center gap-2">
            <LibraryImportDialog />
            <LibraryFormDialog mode="create" />
          </div>
        )}
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>
            Couldn&apos;t load the library. Please refresh the page.
          </AlertDescription>
        </Alert>
      )}

      {/* Filters — plain GET form so it works without client JS. */}
      <Card>
        <CardContent className="pt-6">
          <form
            method="get"
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="q">Search</Label>
              <Input
                id="q"
                name="q"
                defaultValue={q}
                placeholder="Name or code…"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="category">Category</Label>
              <Select id="category" name="category" defaultValue={category}>
                <option value="">All categories</option>
                {LIBRARY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="inactive"
                  value="1"
                  defaultChecked={showInactive}
                  className="h-4 w-4 rounded border-input"
                />
                Show deactivated
              </label>
            </div>
            <div className="flex items-end gap-2">
              <Button type="submit">Apply</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            Items{" "}
            <span className="text-sm font-normal text-muted-foreground">
              ({items.length} shown · {activeCount} active)
            </span>
          </CardTitle>
          <CardDescription>
            Deactivated items stay linked to existing BOQs but are hidden from new
            selections.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {/* Desktop table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="px-6 py-3 font-medium">Code</th>
                  <th className="px-6 py-3 font-medium">Item</th>
                  <th className="px-6 py-3 font-medium">Unit</th>
                  <th className="px-6 py-3 text-right font-medium">Rate</th>
                  <th className="px-6 py-3 text-right font-medium">GST</th>
                  <th className="px-6 py-3 font-medium">Status</th>
                  {canManage && (
                    <th className="px-6 py-3 text-right font-medium">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {items.map((i) => (
                  <tr key={i.id} className="border-b last:border-0">
                    <td className="px-6 py-3 font-mono text-xs text-muted-foreground">
                      {i.item_code ?? "—"}
                    </td>
                    <td className="px-6 py-3">
                      <div className="font-medium">{i.item_name}</div>
                      <div className="text-xs text-muted-foreground">
                        {i.category}
                        {i.sub_category ? ` · ${i.sub_category}` : ""}
                      </div>
                    </td>
                    <td className="px-6 py-3 text-muted-foreground">{i.unit}</td>
                    <td className="px-6 py-3 text-right tabular-nums">
                      {formatINR(i.standard_rate, true)}
                    </td>
                    <td className="px-6 py-3 text-right tabular-nums text-muted-foreground">
                      {i.gst_percent}%
                    </td>
                    <td className="px-6 py-3">
                      {i.is_active ? (
                        <Badge variant="success">Active</Badge>
                      ) : (
                        <Badge variant="muted">Deactivated</Badge>
                      )}
                    </td>
                    {canManage && (
                      <td className="px-6 py-3">
                        <div className="flex items-center justify-end gap-2">
                          <LibraryFormDialog mode="edit" item={i} />
                          <LibraryActiveToggle
                            id={i.id}
                            isActive={i.is_active}
                          />
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <ul className="divide-y md:hidden">
            {items.map((i) => (
              <li key={i.id} className="space-y-3 px-4 py-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-medium">{i.item_name}</div>
                    <div className="font-mono text-xs text-muted-foreground">
                      {i.item_code ?? "—"}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {i.category}
                      {i.sub_category ? ` · ${i.sub_category}` : ""}
                    </div>
                  </div>
                  {i.is_active ? (
                    <Badge variant="success">Active</Badge>
                  ) : (
                    <Badge variant="muted">Deactivated</Badge>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                  <span className="text-muted-foreground">
                    Unit: <span className="text-foreground">{i.unit}</span>
                  </span>
                  <span className="text-muted-foreground">
                    Rate:{" "}
                    <span className="tabular-nums text-foreground">
                      {formatINR(i.standard_rate, true)}
                    </span>
                  </span>
                  <span className="text-muted-foreground">
                    GST:{" "}
                    <span className="tabular-nums text-foreground">
                      {i.gst_percent}%
                    </span>
                  </span>
                </div>
                {canManage && (
                  <div className="flex items-center justify-end gap-2">
                    <LibraryFormDialog mode="edit" item={i} />
                    <LibraryActiveToggle id={i.id} isActive={i.is_active} />
                  </div>
                )}
              </li>
            ))}
          </ul>

          {items.length === 0 && !error && (
            <p className="px-6 py-10 text-center text-sm text-muted-foreground">
              {q || category || showInactive
                ? "No items match these filters."
                : canManage
                  ? "No items yet. Click “Add item” to create the first one."
                  : "The library is empty."}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
