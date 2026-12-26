"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Geometry } from "@/lib/vision/schemas";
import { ScenePlan } from "@/lib/3d-engine/scene-plan";
import {
  deriveArchitecturalModel,
  validateArchitecturalCompleteness,
} from "@/lib/3d-engine/architectural-model";
import { Artifact3DViewport, type PresentationViewMode } from "./artifact-3d-viewport";

type ArchView = "3D" | "Front" | "Side" | "Plan" | "Section" | "Rooms" | "Details";

export interface ArtifactRevisionItem {
  id: string;
  label: string;
  createdAt: string;
  isCurrent: boolean;
}

const VIEW_BADGES: Record<ArchView, string> = {
  "3D": "3D VIEW",
  Front: "FRONT ELEVATION",
  Side: "SIDE ELEVATION",
  Plan: "FLOOR PLAN",
  Section: "SECTION A - A'",
  Rooms: "SPATIAL ROOMS",
  Details: "SPECIFICATIONS",
};

export function ArtifactPresentation({
  artifactId,
  title,
  kind,
  updatedAt,
  payload,
  revisions = [],
}: {
  artifactId?: string;
  title: string;
  kind: string;
  updatedAt: string;
  payload: unknown;
  revisions?: ArtifactRevisionItem[];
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
          paintHex?: string;
          category?: string;
          prompt?: string;
          revisionMeta?: { revisionNumber?: number };
        })
      : null;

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
    if (!scenePlan || !isArchitectural) return null;
    return deriveArchitecturalModel(scenePlan, {
      paintHex: payloadObj?.paintHex,
      geometry: geom,
      prompt: payloadObj?.prompt,
    });
  }, [geom, isArchitectural, payloadObj?.paintHex, payloadObj?.prompt, scenePlan]);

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
    archModel?.levels.find((l) => l.floor === activeFloor)?.label.toUpperCase() ?? "GROUND FLOOR";
  const badgeText =
    activeView === "Plan" ? `FLOOR PLAN – ${activeLevelLabel}` : VIEW_BADGES[activeView];

  const renderViewport = activeView !== "Details" && activeView !== "Rooms" && has3DScene;

  return (
    <div className="flex flex-1 flex-col justify-between overflow-x-hidden rounded-[24px] bg-[#F7F6F0] px-4 py-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-[#27352D] shadow-sm sm:p-7">
      {/* Compact Editorial Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-serif text-xl font-normal tracking-tight text-[#27352D] sm:text-2xl">
            {title || "Modern Residential Building"}
          </h2>
          <p className="mt-0.5 text-xs text-[#777B72]">
            {archModel
              ? `${archModel.floors}-Story ${archModel.category.replace("-", " ")} · ${archModel.overallDimensionsMetres.map((n) => `${n.toFixed(1)}m`).join(" × ")}`
              : `${kind} · Updated ${updatedAt.slice(0, 10)}`}
          </p>
        </div>

        {revisions.length > 1 && (
          <div className="flex flex-wrap items-center gap-1" aria-label="Artifact revisions">
            {revisions.map((rev) => {
              const active = rev.id === artifactId;
              return (
                <Link
                  key={rev.id}
                  href={`/app/artifacts/${rev.id}`}
                  title={rev.createdAt.slice(0, 19)}
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                    active
                      ? "border-[#27352D] bg-[#27352D] text-[#F7F6F0]"
                      : "border-[#27352D]/20 bg-white/80 text-[#27352D]"
                  }`}
                >
                  {rev.label}
                  {rev.isCurrent ? " (Current)" : ""}
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {/* Central Presentation Area */}
      {activeView === "Details" ? (
        <div data-testid="details-panel" className="my-4 flex flex-1 flex-col gap-5">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#777B72]">
              Architectural Specifications
            </h3>
            <dl className="mt-2 divide-y divide-[#27352D]/10 text-sm">
              <div className="flex justify-between gap-4 py-2">
                <dt className="text-[#777B72]">Building category</dt>
                <dd className="font-medium">{scenePlan?.category ?? payloadObj?.category ?? kind}</dd>
              </div>
              <div className="flex justify-between gap-4 py-2">
                <dt className="text-[#777B72]">Floors</dt>
                <dd className="font-medium">{archModel ? archModel.floors : "—"}</dd>
              </div>
              <div className="flex justify-between gap-4 py-2">
                <dt className="text-[#777B72]">Revision</dt>
                <dd className="font-medium">v{payloadObj?.revisionMeta?.revisionNumber ?? 1}</dd>
              </div>
              <div className="flex justify-between gap-4 py-2">
                <dt className="text-[#777B72]">Scene object count</dt>
                <dd className="font-medium">
                  {scenePlan ? scenePlan.objects.length : geom ? geom.walls.length : "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2">
                <dt className="text-[#777B72]">
                  Overall dimensions (
                  {archModel?.dimensionsSource === "supplied" ? "Supplied" : "Conceptual"})
                </dt>
                <dd className="font-medium">
                  {archModel
                    ? `${archModel.overallDimensionsMetres[0].toFixed(2)} × ${archModel.overallDimensionsMetres[2].toFixed(2)} × ${archModel.overallDimensionsMetres[1].toFixed(2)} m`
                    : scenePlan?.objects[0]
                      ? `${scenePlan.objects[0].dimensionsMetres.join(" × ")} m`
                      : "—"}
                </dd>
              </div>
              {completeness && (
                <div className="flex justify-between gap-4 py-2">
                  <dt className="text-[#777B72]">Semantic completeness</dt>
                  <dd className="font-medium">
                    {completeness.score}% ({completeness.complete ? "Complete" : "Partial"})
                  </dd>
                </div>
              )}
            </dl>
          </div>

          {archModel && (
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#777B72]">
                Materials & Structural Elements
              </h3>
              <dl className="mt-2 divide-y divide-[#27352D]/10 text-sm">
                <div className="flex justify-between gap-4 py-2">
                  <dt className="text-[#777B72]">Walls</dt>
                  <dd className="text-right">{archModel.materials.walls}</dd>
                </div>
                <div className="flex justify-between gap-4 py-2">
                  <dt className="text-[#777B72]">Trim & frames</dt>
                  <dd className="text-right">{archModel.materials.trim}</dd>
                </div>
                <div className="flex justify-between gap-4 py-2">
                  <dt className="text-[#777B72]">Roof</dt>
                  <dd className="text-right">{archModel.materials.roof}</dd>
                </div>
                <div className="flex justify-between gap-4 py-2">
                  <dt className="text-[#777B72]">Structural walls / openings</dt>
                  <dd className="text-right">
                    {archModel.walls.length} walls · {archModel.openings.length} openings
                  </dd>
                </div>
              </dl>
            </div>
          )}

          {archModel && archModel.assumptions.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#777B72]">
                Generation Assumptions
              </h3>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-[#777B72]">
                {archModel.assumptions.map((a, idx) => (
                  <li key={idx}>{a}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : activeView === "Rooms" ? (
        <div data-testid="rooms-panel" className="my-4 flex flex-1 flex-col gap-3">
          {archModel ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#777B72]">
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
                        className={`rounded-md border px-2.5 py-1 text-[11px] font-medium ${
                          activeFloor === lvl.floor
                            ? "border-[#27352D] bg-[#27352D] text-[#F7F6F0]"
                            : "border-[#27352D]/20 bg-white/80 text-[#27352D]"
                        }`}
                      >
                        {lvl.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Scaled 2D Spatial Organization Map from shared ArchitecturalModel */}
              <div className="relative mx-auto aspect-[3/2] w-full max-w-xl rounded-xl border border-[#27352D]/20 bg-white/70 p-2">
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
                          fill="#EFECE4"
                          stroke="#27352D"
                          strokeWidth={0.08}
                        />
                        <text
                          x={room.x}
                          y={room.z - 0.15}
                          textAnchor="middle"
                          fontSize={0.42}
                          fill="#27352D"
                          fontWeight="600"
                        >
                          {room.name}
                        </text>
                        <text
                          x={room.x}
                          y={room.z + 0.42}
                          textAnchor="middle"
                          fontSize={0.32}
                          fill="#777B72"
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
                      className="flex items-center justify-between rounded-lg border border-[#27352D]/15 bg-white/75 px-3 py-2 text-xs"
                    >
                      <span className="font-medium">{room.name}</span>
                      <span className="text-[#777B72]">
                        {room.width.toFixed(1)} × {room.depth.toFixed(1)} m · {room.areaSqM.toFixed(1)} m²
                      </span>
                    </li>
                  ))}
              </ul>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-[#27352D]/15 bg-white/60 p-6 text-center text-xs text-[#777B72]">
              No architectural room boundaries were supplied for this {kind} deliverable.
            </div>
          )}
        </div>
      ) : renderViewport ? (
        <Artifact3DViewport
          artifactId={artifactId}
          payload={payload}
          viewMode={activeView as PresentationViewMode}
          activeFloor={activeFloor}
          sectionOffset={sectionOffset}
          onSectionOffsetChange={setSectionOffset}
          onActiveFloorChange={setActiveFloor}
        />
      ) : (
        <div className="my-6 flex flex-1 flex-col items-center justify-center rounded-xl border border-[#27352D]/15 bg-white/60 p-6 text-center">
          <p className="text-sm text-[#27352D]">No 3D model payload available for this artifact.</p>
          <p className="mt-1 text-xs text-[#777B72]">
            Return to Chat to generate or modify this deliverable.
          </p>
        </div>
      )}

      {/* Bottom View Navigation matching Architectural Presentation Reference */}
      <div className="mt-2 flex flex-col items-center gap-2.5">
        <span
          data-testid="active-view-badge"
          className="rounded bg-[#27352D] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#F7F6F0]"
        >
          {badgeText}
        </span>

        <div
          role="tablist"
          aria-label="Architectural views"
          className="flex flex-wrap items-center justify-center gap-1.5"
        >
          {primaryViews.map((view) => (
            <button
              key={view}
              type="button"
              role="tab"
              aria-selected={activeView === view}
              onClick={() => setActiveView(view)}
              className={`min-h-[36px] rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                activeView === view
                  ? "border-[#27352D] bg-[#27352D] text-[#F7F6F0]"
                  : "border-[#27352D]/20 bg-white/85 text-[#27352D] hover:bg-white"
              }`}
            >
              {view}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setActiveView("Details")}
          className={`min-h-[34px] rounded-md border px-4 py-1 text-xs font-medium transition-colors ${
            activeView === "Details"
              ? "border-[#27352D] bg-[#27352D] text-[#F7F6F0]"
              : "border-[#27352D]/20 bg-white/85 text-[#27352D] hover:bg-white"
          }`}
        >
          Details
        </button>
      </div>
    </div>
  );
}
