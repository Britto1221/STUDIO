import "server-only";
import { requireUser } from "@/lib/supabase/server";
import { parseSpecValue } from "./helpers";
import { proposedFact } from "./schemas";

/** Confirmed specifications only (the authoritative design memory), RLS-scoped to the signed-in user. */
export async function getConfirmedSpecs(projectId: string): Promise<{ key: string; label: string; category: string; value: unknown; unit: string | null }[]> {
  const { supabase } = await requireUser();
  const { data } = await supabase
    .from("project_specs")
    .select("key,label,category,value,unit")
    .eq("project_id", projectId)
    .eq("provenance", "confirmed")
    .order("category")
    .order("label");
  return (data ?? []) as { key: string; label: string; category: string; value: unknown; unit: string | null }[];
}

/** Inserts non-confirmed facts for keys the project does not have yet. Existing rows are never touched. */
export async function proposeSpecs(
  projectId: string,
  facts: { key: string; label: string; category: string; value: string; unit: string | null; provenance: "extracted" | "inferred" | "suggested"; source: string }[],
): Promise<{ inserted: number; skipped: number }> {
  const { supabase } = await requireUser();
  const seen = new Set<string>();
  const rows = [];
  for (const f of facts) {
    const p = proposedFact.safeParse(f);
    if (!p.success || seen.has(p.data.key)) continue;
    seen.add(p.data.key);
    rows.push({
      project_id: projectId,
      key: p.data.key,
      label: p.data.label,
      category: p.data.category || "Other",
      value: parseSpecValue(p.data.value),
      unit: p.data.unit || null,
      provenance: p.data.provenance,
      source: p.data.source || null,
    });
  }
  if (rows.length === 0) return { inserted: 0, skipped: facts.length };
  const { data, error } = await supabase
    .from("project_specs")
    .upsert(rows, { onConflict: "project_id,key", ignoreDuplicates: true })
    .select("id");
  if (error) throw new Error("Could not save the suggested specifications.");
  const inserted = data?.length ?? 0;
  return { inserted, skipped: facts.length - inserted };
}
