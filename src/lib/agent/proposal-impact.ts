import type { Geometry } from "@/lib/vision/schemas";
import type { DesignRecord, ProposedCorrection } from "./design-record";

export type ProposalImpact = {
  significant: boolean;
  destructive: boolean;
  reasons: string[];
};

type RawOperation = Record<string, unknown>;

function operationsOf(toolName: string, args: unknown): RawOperation[] {
  if (!args || typeof args !== "object" || Array.isArray(args)) return [];
  const record = args as Record<string, unknown>;
  if (toolName === "apply_architectural_operation") {
    return record.operation && typeof record.operation === "object" ? [record.operation as RawOperation] : [];
  }
  if (Array.isArray(record.operations)) {
    return record.operations.filter((item): item is RawOperation => Boolean(item) && typeof item === "object");
  }
  return [];
}

function elementProvenance(model: Geometry | undefined, id: string): string | undefined {
  if (!model) return undefined;
  const pools: readonly unknown[][] = [
    model.walls, model.openings, model.columns ?? [], model.stairs ?? [], model.slabs ?? [],
    model.forms ?? [], model.rooms ?? [], model.pergolas ?? [], model.assemblies ?? [],
  ];
  for (const pool of pools) {
    const hit = pool.find((item) => Boolean(item) && typeof item === "object" && (item as { id?: unknown }).id === id) as { provenance?: string } | undefined;
    if (hit) return hit.provenance;
  }
  return undefined;
}

const DESTRUCTIVE_KINDS = /^(?:remove_|delete_|clear_|reset_|replace_|rebuild_)/i;
const BENIGN_AUTONOMOUS = new Set([
  "set_wall_height", "set_opening", "set_form_parameter", "set_component", "set_element_material",
  "set_surface_material", "set_render_settings", "transform_form", "move_wall_end", "add_opening",
]);

function numeric(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/**
 * Classifies one AI-proposed correction. Autonomous repair is limited to small, scoped,
 * non-destructive edits on unconfirmed elements. Destructive changes, structural or spatial
 * changes, confirmed-element changes and acknowledgement requests always need human approval.
 */
export function classifyProposalImpact(
  proposal: Pick<ProposedCorrection, "toolName" | "args">,
  model: Geometry | undefined,
  record: DesignRecord,
): ProposalImpact {
  void record;
  const reasons: string[] = [];
  let destructive = false;
  let significant = false;
  const ops = operationsOf(proposal.toolName, proposal.args);

  if (proposal.toolName === "configure_render_settings") {
    return { significant: false, destructive: false, reasons: ["View-only render setting."] };
  }
  if (!ops.length) {
    return { significant: true, destructive: false, reasons: ["Unrecognised or empty architectural change."] };
  }

  for (const op of ops) {
    const kind = typeof op.kind === "string" ? op.kind : "";
    if (!kind || DESTRUCTIVE_KINDS.test(kind)) {
      destructive = true;
      significant = true;
      reasons.push(`Destructive operation ${kind || "unknown"}.`);
      continue;
    }
    if (op.acknowledge === true) {
      significant = true;
      reasons.push(`Operation ${kind} requested overriding protected architecture.`);
    }
    const targetIds = [op.wallId, op.openingId, op.formId, op.elementId, op.slabId, op.stairId, op.columnId, op.roofId, op.levelId]
      .filter((id): id is string => typeof id === "string" && id.length > 0);
    if (kind !== "set_wall_height") {
      for (const id of targetIds) {
        if (elementProvenance(model, id) === "confirmed") {
          significant = true;
          reasons.push(`Operation ${kind} targets confirmed element ${id}.`);
        }
      }
    }
    if (kind === "set_wall_height") {
      // Small proportional tweaks are the only autonomous edit allowed on a wall; larger changes,
      // removals, replacements and structural edits always need human approval.
      const wallId = typeof op.wallId === "string" ? op.wallId : "";
      const wall = model?.walls.find((item) => item.id === wallId);
      const next = numeric(op.height);
      if (next === undefined) {
        significant = true;
        reasons.push(`Wall height change on ${wallId || "unknown wall"} has no valid height.`);
      } else if (wall) {
        const delta = Math.abs(next - wall.height);
        if (delta >= 0.5 || (wall.provenance === "confirmed" && delta > 0.25)) {
          significant = true;
          reasons.push(`Wall height change on ${wall.provenance === "confirmed" ? `confirmed element ${wallId}` : wallId} exceeds the minor adjustment limit.`);
        }
      }
      // A missing wall is left to deterministic tool validation, which rejects it without changing geometry.
    } else if (kind === "move_wall_end") {
      significant = true;
      reasons.push("Moving a wall end changes spatial geometry significantly.");
    } else if (!BENIGN_AUTONOMOUS.has(kind)) {
      significant = true;
      reasons.push(`Operation ${kind} is outside the small autonomous edit allow-list.`);
    }
  }
  const unique = [...new Set(reasons)];
  return { significant, destructive, reasons: unique };
}

/** True when a proposal may be applied autonomously within the bounded critique cycles. */
export function canAutonomouslyApply(proposal: Pick<ProposedCorrection, "toolName" | "args">, model: Geometry | undefined, record: DesignRecord): boolean {
  const impact = classifyProposalImpact(proposal, model, record);
  return !impact.significant && !impact.destructive;
}
