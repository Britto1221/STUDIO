"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Geometry } from "@/lib/vision/schemas";
import { ScenePlan } from "@/lib/3d-engine/scene-plan";
import {
  deriveArchitecturalModel,
  validateArchitecturalCompleteness,
  type ArchitecturalModel,
} from "@/lib/3d-engine/architectural-model";
import { Artifact3DViewport, type PresentationViewMode } from "./artifact-3d-viewport";
import type { ArtifactLifecycleRecord } from "@/lib/artifacts/lifecycle";

type ArchView = "3D" | "Front" | "Side" | "Plan" | "Section" | "Rooms" | "Details";

export interface ArtifactRevisionItem {
  id: string;
  label: string;
  createdAt: string;
  isCurrent: boolean;
}

const VIEW_BADGES: Record<ArchView, string> = {
  "3D": "3D view",
  Front: "Front elevation",
  Side: "Side elevation",
  Plan: "Floor plan",
  Section: "Section A–A'",
  Rooms: "Spatial rooms",
  Details: "Specifications",
};

export function ArtifactPresentation({
  artifactId,
  title,
  kind,
  updatedAt,
  payload,
  revisions = [],
  serverArchModel = null,
}: {
  artifactId?: string;
  title: string;
  kind: string;
  updatedAt: string;
  payload: unknown;
  revisions?: ArtifactRevisionItem[];
  serverArchModel?: ArchitecturalModel | null;
}) {
  const [activeView, setActiveView] = useState<ArchView>("3D");
  const [activeFloor, setActiveFloor] = useState<number>(0);
  const [sectionOffset, setSectionOffset] = useState<number>(0.4);

  const candidate =
    payload && typeof payload === "object" && "geometry" in payload
      ? (payload as { geometry?: unknown }).geometry
      : payload;
  const parsed = Geometry.safeParse(candidate);
  const geom = parsed.success ? parsed.data : null;

  const payloadObj =
    payload && typeof payload === "object"
      ? (payload as {
          scenePlan?: unknown;
          archSpec?: unknown;
          exportFormat?: string;
          paintHex?: string;
          category?: string;
          prompt?: string;
          revisionMeta?: { revisionNumber?: number };
          lifecycle?: ArtifactLifecycleRecord;
        })
      : null;
  const lifecycle = payloadObj?.lifecycle ?? null;
  const effectiveValidationStatus =
    lifecycle && lifecycle.revisions.lastValidatedRevision !== null && lifecycle.revisions.lastValidatedRevision < lifecycle.revisions.latestWorkingRevision
      ? "needs_revalidation"
      : lifecycle?.revisions.validationStatus ?? "unvalidated";
  const validationBadgeLabel: Record<string, string> = {
    valid: "Validated",
    failed: "Validation failed",
    needs_revalidation: "Needs revalidation",
    unvalidated: "Not validated",
  };

  const rawScenePlan = payloadObj?.scenePlan;
  const scenePlan = useMemo(() => {
    const res = rawScenePlan ? ScenePlan.safeParse(rawScenePlan) : null;
    return res?.success ? res.data : null;
  }, [rawScenePlan]);

  const isArchitectural =
    Boolean(geom) ||
    scenePlan?.category === "residential-architecture" ||
    scenePlan?.category === "architectural-interior" ||
    payloadObj?.category === "architecture";

  const archModel = useMemo(() => {
    if (serverArchModel) {
      return serverArchModel;
    }
    if (!scenePlan || !isArchitectural) return null;
    return deriveArchitecturalModel(scenePlan, {
      paintHex: payloadObj?.paintHex,
      geometry: geom,
      prompt: payloadObj?.prompt,
    });
  }, [geom, isArchitectural, payloadObj?.paintHex, payloadObj?.prompt, scenePlan, serverArchModel]);

  const hasExportableGlb = Boolean(artifactId && (payloadObj?.exportFormat === "glb" || payloadObj?.archSpec));

  const completeness = useMemo(
    () => (archModel ? validateArchitecturalCompleteness(archModel) : null),
    [archModel],
  );

  const has3DScene = Boolean(scenePlan) || kind === "3d_model";
  const primaryViews: ArchView[] =
    isArchitectural || has3DScene
      ? ["3D", "Front", "Side", "Plan", "Section", "Rooms"]
      : ["3D"];

  const activeLevelLabel =
    archModel?.levels.find((l) => l.floor === activeFloor)?.label ?? "Ground floor";
  const badgeText =
    activeView === "Plan" ? `Floor plan · ${activeLevelLabel}` : VIEW_BADGES[activeView];

  const renderViewport = activeView !== "Details" && activeView !== "Rooms" && has3DScene;
  const isLightViewport = renderViewport || activeView === "Rooms";
  const floatingActiveCls = isLightViewport
    ? "border-[#263D32] bg-[#263D32] text-[#F8F6F0] shadow-md"
    : "border-[#F8F6F0] bg-[#F8F6F0] text-[#252724] shadow-md";
  const floatingIdleCls = isLightViewport
    ? "border-[#252724]/15 bg-[#252724]/80 text-[#F8F6F0] backdrop-blur-md hover:bg-[#252724]"
    : "border-[#F8F6F0]/25 bg-[#F8F6F0]/15 text-[#F8F6F0] backdrop-blur-md hover:bg-[#F8F6F0]/25";

  return (
    <div className="relative flex flex-1 flex-col justify-between overflow-hidden rounded-2xl border border-line bg-[#F7F6F0] text-ink shadow-[var(--shadow-card)]">
      {/* Floating Top Header Overlay */}
      <div className="pointer-events-none absolute left-4 right-4 top-3 z-20 flex flex-wrap items-start justify-between gap-2">
        <div className="pointer-events-auto rounded-xl bg-[#252724]/80 px-3.5 py-2 text-[#F8F6F0] backdrop-blur-md">
          <h2 className="font-display text-balance text-sm font-normal sm:text-base">
            {title || "Modern Residential Building"}
          </h2>
          <p className="num text-[11px] text-[#F8F6F0]/75">
            {archModel
              ? `${archModel.floors}-Story ${archModel.category.replace("-", " ")} · ${archModel.overallDimensionsMetres.map((n) => `${n.toFixed(1)}m`).join(" × ")}`
              : `${kind} · Updated ${updatedAt.slice(0, 10)}`}
          </p>
          {lifecycle && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]" data-testid="artifact-lifecycle-badges">
              <span
                className={`rounded-full px-2 py-0.5 font-medium ${
                  effectiveValidationStatus === "valid"
                    ? "bg-[#263D32] text-[#F8F6F0]"
                    : effectiveValidationStatus === "failed"
                      ? "bg-[#7F2D2D] text-[#F8F6F0]"
                      : "bg-[#6E5634] text-[#F8F6F0]"
                }`}
              >
                {validationBadgeLabel[effectiveValidationStatus]}
              </span>
              <span className="num rounded-full bg-[#F8F6F0]/15 px-2 py-0.5 text-[#F8F6F0]">
                Working v{lifecycle.revisions.latestWorkingRevision}
              </span>
              <span className="num rounded-full bg-[#F8F6F0]/15 px-2 py-0.5 text-[#F8F6F0]">
                Validated {lifecycle.revisions.lastValidatedRevision !== null ? `v${lifecycle.revisions.lastValidatedRevision}` : "—"}
              </span>
              <span className="num rounded-full bg-[#F8F6F0]/15 px-2 py-0.5 text-[#F8F6F0]">
                Saved {lifecycle.revisions.lastPersistedRevision !== null ? `v${lifecycle.revisions.lastPersistedRevision}` : "—"}
              </span>
            </div>
          )}
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5" aria-label="Artifact actions">
          {hasExportableGlb && artifactId && (
            <a
              href={`/api/artifacts/${encodeURIComponent(artifactId)}/export`}
              download
              className="rounded-lg border border-[#263D32] bg-[#263D32] px-2.5 py-1 text-[11px] font-medium text-[#F8F6F0] shadow-md transition-colors hover:bg-[#1E3128]"
              data-testid="export-glb-button"
            >
              Export GLB
            </a>
          )}
          {revisions.length > 1 &&
            revisions.map((rev) => {
              const active = rev.id === artifactId;
              return (
                <Link
                  key={rev.id}
                  href={`/app/artifacts/${rev.id}`}
                  title={rev.createdAt.slice(0, 19)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    active ? floatingActiveCls : floatingIdleCls
                  }`}
                >
                  {rev.label}
                  {rev.isCurrent ? " (Current)" : ""}
                </Link>
              );
            })}
        </div>
      </div>

      {/* Central Presentation Area */}
      {activeView === "Details" ? (
        <div data-testid="details-panel" className="my-5 flex flex-1 flex-col gap-5">
          {/* Architectural Key Metrics Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-line bg-surface/60 px-3.5 py-2.5">
              <p className="text-xs font-medium text-ink-muted">Dimensions</p>
              <p className="num mt-1 text-sm font-medium text-ink">
                {archModel
                  ? `${archModel.overallDimensionsMetres[0].toFixed(1)} × ${archModel.overallDimensionsMetres[2].toFixed(1)} × ${archModel.overallDimensionsMetres[1].toFixed(1)} m`
                  : scenePlan?.objects[0]
                    ? `${scenePlan.objects[0].dimensionsMetres.join(" × ")} m`
                    : "—"}
              </p>
            </div>
            <div className="rounded-xl border border-line bg-surface/60 px-3.5 py-2.5">
              <p className="text-xs font-medium text-ink-muted">Storeys</p>
              <p className="num mt-1 text-sm font-medium text-ink">
                {archModel ? `${archModel.floors} Levels` : "—"}
              </p>
            </div>
            <div className="rounded-xl border border-line bg-surface/60 px-3.5 py-2.5">
              <p className="text-xs font-medium text-ink-muted">Structure</p>
              <p className="num mt-1 text-sm font-medium text-ink">
                {archModel ? `${archModel.walls.length}w · ${archModel.openings.length}op` : "—"}
              </p>
            </div>
            <div className="rounded-xl border border-line bg-surface/60 px-3.5 py-2.5">
              <p className="text-xs font-medium text-ink-muted">Completeness</p>
              <p className="num mt-1 text-sm font-medium text-ink">
                {completeness ? `${completeness.score}%` : "Verified"}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div>
              <h3 className="text-xs font-semibold text-ink-muted">
                Architectural specifications
              </h3>
              <dl className="mt-2.5 divide-y divide-line/80 rounded-xl border border-line bg-surface/40 px-4 text-sm">
                <div className="flex justify-between gap-4 py-2.5">
                  <dt className="text-ink-muted">Building category</dt>
                  <dd className="text-right font-medium text-ink">{scenePlan?.category ?? payloadObj?.category ?? kind}</dd>
                </div>
                <div className="flex justify-between gap-4 py-2.5">
                  <dt className="text-ink-muted">Floors</dt>
                  <dd className="num font-medium text-ink">{archModel ? archModel.floors : "—"}</dd>
                </div>
                <div className="flex justify-between gap-4 py-2.5">
                  <dt className="text-ink-muted">Revision</dt>
                  <dd className="num font-medium text-ink">v{payloadObj?.revisionMeta?.revisionNumber ?? 1}</dd>
                </div>
                <div className="flex justify-between gap-4 py-2.5">
                  <dt className="text-ink-muted">Scene object count</dt>
                  <dd className="num font-medium text-ink">
                    {scenePlan ? scenePlan.objects.length : geom ? geom.walls.length : "—"}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 py-2.5">
                  <dt className="text-ink-muted">
                    Overall dimensions ({archModel?.dimensionsSource === "supplied" ? "Supplied" : "Conceptual"})
                  </dt>
                  <dd className="num text-right font-medium text-ink">
                    {archModel
                      ? `${archModel.overallDimensionsMetres[0].toFixed(2)} × ${archModel.overallDimensionsMetres[2].toFixed(2)} × ${archModel.overallDimensionsMetres[1].toFixed(2)} m`
                      : scenePlan?.objects[0]
                        ? `${scenePlan.objects[0].dimensionsMetres.join(" × ")} m`
                        : "—"}
                  </dd>
                </div>
                {completeness && (
                  <div className="flex justify-between gap-4 py-2.5">
                    <dt className="text-ink-muted">Semantic completeness</dt>
                    <dd className="num text-right font-medium text-ink">
                      {completeness.score}% ({completeness.complete ? "Complete" : "Partial"})
                    </dd>
                  </div>
                )}
              </dl>
            </div>

            {archModel && (
              <div>
                <h3 className="text-xs font-semibold text-ink-muted">
                  Materials &amp; structural elements
                </h3>
                <dl className="mt-2.5 divide-y divide-line/80 rounded-xl border border-line bg-surface/40 px-4 text-sm">
                  <div className="flex justify-between gap-4 py-2.5">
                    <dt className="text-ink-muted">Walls</dt>
                    <dd className="text-right text-ink">{archModel.materials.walls}</dd>
                  </div>
                  <div className="flex justify-between gap-4 py-2.5">
                    <dt className="text-ink-muted">Trim &amp; frames</dt>
                    <dd className="text-right text-ink">{archModel.materials.trim}</dd>
                  </div>
                  <div className="flex justify-between gap-4 py-2.5">
                    <dt className="text-ink-muted">Roof</dt>
                    <dd className="text-right text-ink">{archModel.materials.roof}</dd>
                  </div>
                  <div className="flex justify-between gap-4 py-2.5">
                    <dt className="text-ink-muted">Structural walls / openings</dt>
                    <dd className="num text-right text-ink">
                      {archModel.walls.length} walls · {archModel.openings.length} openings
                    </dd>
                  </div>
                </dl>
              </div>
            )}
          </div>

          {archModel && archModel.assumptions.length > 0 && (
            <div className="rounded-xl border border-line bg-surface/35 px-4 py-3">
              <h3 className="text-xs font-semibold text-ink-muted">
                Generation assumptions
              </h3>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-pretty text-xs text-ink-muted">
                {archModel.assumptions.map((a, idx) => (
                  <li key={idx}>{a}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : activeView === "Rooms" ? (
        <div data-testid="rooms-panel" className="my-5 flex flex-1 flex-col gap-3">
          {archModel ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="num text-xs font-medium text-ink-muted">
                  {archModel.rooms.length} spatial zones · Dimensions:{" "}
                  {archModel.dimensionsSource === "supplied" ? "Supplied" : "Conceptual"}
                </span>
                {archModel.levels.length > 1 && (
                  <div className="flex gap-1.5">
                    {archModel.levels.map((lvl) => (
                      <button
                        key={lvl.floor}
                        type="button"
                        onClick={() => setActiveFloor(lvl.floor)}
                        className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          activeFloor === lvl.floor
                            ? "border-accent bg-accent text-accent-ink"
                            : "border-line bg-surface text-ink hover:border-line-strong"
                        }`}
                      >
                        {lvl.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Scaled 2D Spatial Organization Map from shared ArchitecturalModel */}
              <div className="relative mx-auto aspect-[3/2] w-full max-w-xl rounded-xl border border-line bg-canvas p-2">
                <svg
                  viewBox="-7 -5 14 10"
                  className="h-full w-full"
                  aria-label="Architectural room layout diagram"
                >
                  {archModel.rooms
                    .filter((r) => r.floor === activeFloor)
                    .map((room) => (
                      <g key={room.id}>
                        <rect
                          x={room.x - room.width / 2}
                          y={room.z - room.depth / 2}
                          width={room.width}
                          height={room.depth}
                          fill="var(--surface)"
                          stroke="var(--ink)"
                          strokeWidth={0.08}
                        />
                        <text
                          x={room.x}
                          y={room.z - 0.15}
                          textAnchor="middle"
                          fontSize={0.42}
                          fill="var(--ink)"
                          fontWeight="600"
                        >
                          {room.name}
                        </text>
                        <text
                          x={room.x}
                          y={room.z + 0.42}
                          textAnchor="middle"
                          fontSize={0.32}
                          fill="var(--ink-muted)"
                        >
                          {room.width.toFixed(1)}×{room.depth.toFixed(1)}m ({room.areaSqM.toFixed(1)}m²)
                        </text>
                      </g>
                    ))}
                </svg>
              </div>

              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {archModel.rooms
                  .filter((r) => r.floor === activeFloor)
                  .map((room) => (
                    <li
                      key={room.id}
                      className="flex items-center justify-between rounded-xl border border-line bg-surface/60 px-3.5 py-2.5 text-xs"
                    >
                      <span className="font-medium text-ink">{room.name}</span>
                      <span className="num text-ink-muted">
                        {room.width.toFixed(1)} × {room.depth.toFixed(1)} m · {room.areaSqM.toFixed(1)} m²
                      </span>
                    </li>
                  ))}
              </ul>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-line bg-surface/40 p-6 text-center text-xs text-ink-muted">
              No architectural room boundaries were supplied for this {kind} deliverable.
            </div>
          )}
        </div>
      ) : renderViewport ? (
        <Artifact3DViewport
          key={artifactId}
          artifactId={artifactId}
          payload={payload}
          serverArchModel={archModel}
          viewMode={activeView as PresentationViewMode}
          activeFloor={activeFloor}
          sectionOffset={sectionOffset}
          onSectionOffsetChange={setSectionOffset}
          onActiveFloorChange={setActiveFloor}
        />
      ) : (
        <div className="my-6 flex flex-1 flex-col items-center justify-center rounded-xl border border-line bg-surface/40 p-6 text-center">
          <p className="text-sm text-ink">No 3D model payload available for this artifact.</p>
          <p className="mt-1 text-xs text-ink-muted">
            Return to Chat to generate or modify this deliverable.
          </p>
        </div>
      )}

      {/* Floating Bottom View Navigation (adapts contrast to background) */}
      <div className="pointer-events-none absolute bottom-4 left-3 right-3 z-20 flex flex-col items-center gap-2">
        <span
          data-testid="active-view-badge"
          className={`pointer-events-auto rounded-full border px-3 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] ${floatingActiveCls}`}
        >
          {badgeText}
        </span>

        <div
          role="tablist"
          aria-label="Architectural views"
          className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5"
        >
          {primaryViews.map((view) => (
            <button
              key={view}
              type="button"
              role="tab"
              aria-selected={activeView === view}
              onClick={() => setActiveView(view)}
              className={`min-h-[34px] cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                activeView === view ? floatingActiveCls : floatingIdleCls
              }`}
            >
              {view}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setActiveView("Details")}
            className={`min-h-[34px] cursor-pointer rounded-full border px-3.5 py-1 text-xs font-medium transition-colors ${
              activeView === "Details" ? floatingActiveCls : floatingIdleCls
            }`}
          >
            Details
          </button>
        </div>
      </div>
    </div>
  );
}
