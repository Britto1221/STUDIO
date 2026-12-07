import { modelEvolutionSeriesSvg } from "@/features/vision/sheets/vector-sketch";
import { validateGeometry } from "@/lib/geometry/validate";
import { changedTargets } from "@/lib/model/operations";
import { Geometry } from "@/lib/vision/schemas";
import type { ArtifactRow } from "@/types/db";
import type { ChatOrchestratorOutput } from "./orchestrator";
import { renderGeometryThumbnailSvg } from "./thumbnail";

export function modelHistoryRequest(message: string) {
  if (/^(?:show|list) (?:design|model) (?:history|revisions)[.!]?$/i.test(message.trim())) return { kind: "list" as const };
  const match = /^restore revision ([1-6])[.!]?$/i.exec(message.trim());
  return match ? { kind: "restore" as const, index: Number(match[1]) - 1 } : null;
}

type Request = NonNullable<ReturnType<typeof modelHistoryRequest>>;
const state = (row: ArtifactRow) => Geometry.safeParse(row.payload.geometry ?? row.payload).data;
const unavailable = (replyText: string): ChatOrchestratorOutput => ({ replyText, blocks: [], toolCalls: [] });

export async function reviewModelHistory(request: Request, active: ArtifactRow | null,
  load: (id: string) => Promise<ArtifactRow | null>): Promise<ChatOrchestratorOutput & { restored?: ArtifactRow }> {
  if (!active || active.kind !== "3d_model" || active.payload.sourceMonument) return unavailable("Open a saved editable model to see its design history.");
  const entries = [{ row: active, geometry: state(active) }];
  while (entries.length < 6) {
    const nextId = entries.at(-1)?.row.parent_id;
    if (!nextId || entries.some(({ row }) => row.id === nextId)) break;
    const row = await load(nextId);
    if (!row || row.user_id !== active.user_id || row.conversation_id !== active.conversation_id || row.project_id !== active.project_id || row.kind !== "3d_model" || row.payload.sourceMonument) break;
    entries.push({ row, geometry: state(row) });
  }
  const current = entries[0].geometry;
  if (!current) return unavailable("Studio could not read the current saved revision.");

  if (request.kind === "list") {
    const result = unavailable(entries.map(({ row, geometry }, i) => `${i + 1}. ${row.title}${i === 0 ? " (current)" : ""}${geometry ? "" : " (unreadable)"}`).join("\n") +
      (entries.length > 1 ? "\n\nTo restore an earlier model, send `Restore revision 2` with its number." : ""));
    const states = entries.flatMap(({ row, geometry }, i) => geometry ? [{ model: geometry, title: `${i + 1}. ${row.title}` }] : []).reverse();
    if (states.length >= 2 && states.every(({ model }) => model.walls.length < 160 && (model.forms?.length ?? 0) < 40)) {
      try {
        const svg = modelEvolutionSeriesSvg(states, true);
        if (svg.length <= 500_000) result.blocks.push({ type: "artifact_3d", id: "saved-design-evolution", previewOnly: true,
          title: "Saved design evolution", summary: "Recorded model revisions, oldest to newest", provenance: "suggested",
          thumbnailUrl: renderGeometryThumbnailSvg(current, active.title), sketchLabel: "Download revision diagram",
          sketchUrl: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`, geometry: current,
          stats: { walls: current.walls.length, forms: current.forms?.length ?? 0, openings: current.openings.length, levels: current.levels?.length || 1 } });
      } catch { /* The exact saved revision list remains available. */ }
    }
    return result;
  }

  const selected = entries[request.index];
  if (!selected?.geometry || request.index === 0) return unavailable("Choose an earlier readable revision from `Show design history`.");
  const protectedIds = new Set([...current.walls, ...current.openings, ...(current.slabs ?? []), ...(current.forms ?? []),
    ...(current.rooms ?? []), ...(current.columns ?? []), ...(current.pergolas ?? []), ...(current.stairs ?? [])]
    .filter(({ provenance }) => provenance === "confirmed" || provenance === "observed").map(({ id }) => id));
  const changed = changedTargets(current, selected.geometry);
  if (current.units !== selected.geometry.units || changed.includes("siteEvidence") || changed.some((id) => protectedIds.has(id)) ||
      ((current.roof.provenance === "observed" || current.roof.provenance === "confirmed") && changed.includes("roof")) ||
      (current.facade?.provenance === "confirmed" && changed.includes("facade"))) {
    return unavailable("That revision would change protected geometry or site evidence. The current model remains active.");
  }
  if (!validateGeometry(selected.geometry).ok) return unavailable("The saved revision does not pass current geometry validation.");
  const geometry = { ...selected.geometry, revision: (current.revision ?? 0) + 1 };
  const thumbnailUrl = renderGeometryThumbnailSvg(geometry, selected.row.title);
  return { restored: selected.row, createdGeometry: geometry, createdTitle: selected.row.title, thumbnailUrl,
    replyText: `Restored revision ${request.index + 1} as a new model revision. Both saved versions remain in the design history.`,
    toolCalls: [{ name: "restore_model_revision", status: "ok", summary: "Validated and restored the saved model snapshot" }],
    blocks: [{ type: "artifact_3d", id: "restored-studio-model", title: selected.row.title, summary: "Restored editable model",
      geometry, thumbnailUrl, provenance: "suggested", stats: { walls: geometry.walls.length, forms: geometry.forms?.length ?? 0,
        openings: geometry.openings.length, levels: geometry.levels?.length || 1 } }] };
}
