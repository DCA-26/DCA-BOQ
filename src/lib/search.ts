import { createClient } from "@/lib/supabase/server";
import type { SearchItem } from "@/components/layout/nav-search";

// Builds the RLS-scoped quick-search index for the signed-in user. Each query
// only returns rows the caller is allowed to see, so the result set already
// respects role visibility (e.g. contractors get tenders only, clients their own
// projects/BOQs). Tenders are excluded for the client role per CLAUDE.md §11.
export async function buildSearchIndex(role: string): Promise<SearchItem[]> {
  const supabase = createClient();
  const items: SearchItem[] = [];

  const wantsProjects = role !== "contractor";
  const wantsBoqs = role !== "contractor";
  const wantsTenders = role !== "client";

  const [projects, boqs, tenders] = await Promise.all([
    wantsProjects
      ? supabase
          .from("projects")
          .select("id, name, project_code")
          .order("updated_at", { ascending: false })
          .limit(100)
      : Promise.resolve({ data: null }),
    wantsBoqs
      ? supabase
          .from("boqs")
          .select("id, title, boq_number")
          .order("updated_at", { ascending: false })
          .limit(200)
      : Promise.resolve({ data: null }),
    wantsTenders
      ? supabase
          .from("tenders")
          .select("id, title, tender_number")
          .order("updated_at", { ascending: false })
          .limit(200)
      : Promise.resolve({ data: null }),
  ]);

  for (const p of (projects.data as
    | { id: string; name: string; project_code: string | null }[]
    | null) ?? []) {
    items.push({
      id: p.id,
      type: "project",
      title: p.name,
      subtitle: p.project_code,
      href: `/projects/${p.id}`,
    });
  }
  for (const b of (boqs.data as
    | { id: string; title: string; boq_number: string | null }[]
    | null) ?? []) {
    items.push({
      id: b.id,
      type: "boq",
      title: b.title,
      subtitle: b.boq_number,
      href: `/boqs/${b.id}`,
    });
  }
  for (const t of (tenders.data as
    | { id: string; title: string; tender_number: string | null }[]
    | null) ?? []) {
    items.push({
      id: t.id,
      type: "tender",
      title: t.title,
      subtitle: t.tender_number,
      href: `/tenders/${t.id}`,
    });
  }

  return items;
}
