import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireUser } from "@/lib/supabase/server";
import { PROJECT_GEOMETRY_KEY } from "@/lib/vision/deliverables";
import { SpecFact } from "@/lib/vision/schemas";
import { parseSpecValue } from "./helpers";
import { proposedFact } from "./schemas";

/** Read the bounded project memory shared by the Vision and chat model compilers. */
export async function loadConfirmedDesignFacts(supabase: SupabaseClient, projectId: string, userId: string): Promise<SpecFact[]> {
  const { data, error } = await supabase.from("project_specs")
    .select("key,label,category,value,unit,source")
    .eq("project_id", projectId).eq("user_id", userId).eq("provenance", "confirmed")
    .neq("key", PROJECT_GEOMETRY_KEY)
    .order("protected", { ascending: false }).order("key").limit(80);
  if (error) throw new Error("Could not load the confirmed project specifications.");
  return (data ?? []).flatMap((row): SpecFact[] => {
    const value = typeof row.value === "string" ? row.value : JSON.stringify(row.value);
    const parsed = SpecFact.safeParse({ ...row, value, source: row.source?.slice(0, 200) || "Confirmed project specification", provenance: "confirmed" });
    return parsed.success ? [parsed.data] : [];
  });
}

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
