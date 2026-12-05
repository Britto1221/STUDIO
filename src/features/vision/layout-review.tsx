"use client";

import { useState, type MouseEvent } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/misc";
import type { PlanLayout } from "@/lib/vision/layout-schema";
import { wallLine } from "@/lib/vision/layout-svg";
import { SketchModel } from "@/lib/vision/schemas";
import { replaceSketchLayout } from "@/lib/vision/sketch-model";
import { ReferencePreview, useVisionAsset } from "./reference-preview";
import type { VisionAsset } from "./session";

type Point = [number, number];
const field = "min-h-10 rounded-md border border-line bg-raised px-2 text-sm";
const wallName = (id: string) => `Wall ${Number(id.replace(/^lw/, "")) + 1}`;
const ring = (points: Point[]) => `M${points.map((p) => p.join(",")).join("L")}Z`;

export function LayoutReview({ model, sources, onChange }: {
  model: SketchModel; sources: VisionAsset[]; onChange(model: SketchModel): void;
}) {
  const [source, setSource] = useState(model.layouts?.[0]?.imageIndex);
  const layout = model.layouts?.find((item) => item.imageIndex === source) ?? model.layouts?.[0];
  if (!layout) return null;
  return (
    <section className="grid gap-3 rounded-lg border border-line bg-raised p-4" aria-label="Review the floor plan">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-ink">Review the floor plan</h3>
        {(model.layouts?.length ?? 0) > 1 ? (
          <label className="flex items-center gap-2 text-sm">Drawing
            <select className={field} value={layout.imageIndex} onChange={(event) => setSource(Number(event.target.value))}>
              {model.layouts?.map((item) => <option key={item.imageIndex} value={item.imageIndex}>{sources[item.imageIndex]?.name ?? `Reference ${item.imageIndex + 1}`}</option>)}
            </select>
          </label>
        ) : null}
      </div>
      <Drawing key={layout.imageIndex} layout={layout} asset={sources[layout.imageIndex]} model={model} onChange={onChange} />
    </section>
  );
}

function Drawing({ layout, asset, model, onChange }: {
  layout: PlanLayout; asset?: VisionAsset; model: SketchModel; onChange(model: SketchModel): void;
}) {
  const { reference, failed } = useVisionAsset(asset);
  const [selected, setSelected] = useState("");
  const [adding, setAdding] = useState(false);
  const [start, setStart] = useState<Point>();
  const [message, setMessage] = useState("");
  const [working, setWorking] = useState(false);

  async function edit(action: import("@/lib/vision/layout").LayoutEdit) {
    setWorking(true);
    try {
      const { correctLayout } = await import("@/lib/vision/layout");
      const result = replaceSketchLayout(model, layout, correctLayout(layout, action));
      if (!result) return setMessage("This correction changes a confirmed room. Review the affected room before changing its walls.");
      const parsed = SketchModel.safeParse(result);
      if (!parsed.success) return setMessage("The revised plan exceeds Studio’s supported layout size.");
      onChange(parsed.data);
      setSelected("");
      setAdding(false);
      setStart(undefined);
      setMessage("Plan updated.");
    } catch {
      setMessage("The correction could not be applied.");
    } finally {
      setWorking(false);
    }
  }

  function pick(event: MouseEvent<SVGSVGElement>) {
    if (!adding || working) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const point: Point = [(event.clientX - bounds.left) / bounds.width, (event.clientY - bounds.top) / bounds.height];
    if (!start) return setStart(point);
    if (Math.hypot(start[0] - point[0], start[1] - point[1]) < 0.015) {
      setMessage("Choose a second point farther from the start.");
      return;
    }
    void edit({ op: "add_wall", a: start, b: point });
  }

  return (
    <>
      <p className="text-sm text-ink-muted">Compare the drawing and the redrawn layout. Select a wall to remove it, or mark two points to add a partition.</p>
      <div className="grid gap-3 lg:grid-cols-2">
        <figure className="min-w-0">
          <figcaption className="mb-1 text-xs text-ink-muted">Source drawing</figcaption>
          {reference && asset ? <ReferencePreview asset={asset} url={reference.url} />
            : <p className="text-sm text-ink-muted">{failed || !asset ? "Source image unavailable." : "Loading drawing…"}</p>}
        </figure>
        <figure className="min-w-0">
          <figcaption className="mb-1 text-xs text-ink-muted">Reconstructed layout</figcaption>
          <svg role="img" aria-label="Plan walls, rooms and openings" viewBox="0 0 1 1" preserveAspectRatio="none" onClick={pick}
            className={`block w-full rounded border border-line bg-canvas ${adding ? "cursor-crosshair" : ""}`} style={{ aspectRatio: layout.aspect }}>
            {layout.rooms.map((room) => <path key={room.id} d={[ring(room.outline), ...room.holes.map(ring)].join(" ")}
              fillRule="evenodd" className={room.label ? "fill-accent/10" : "fill-clay/15"}><title>{room.label ?? "Unnamed space"}</title></path>)}
            {layout.walls.map((wall) => <polyline key={wall.id} points={wallLine(wall, layout.aspect).map((p) => p.join(",")).join(" ")}
              data-wall={wall.id} fill="none" vectorEffect="non-scaling-stroke" strokeWidth={selected === wall.id ? 5 : wall.outer ? 3 : 2}
              className={selected === wall.id ? "stroke-clay" : "stroke-ink"} onClick={() => { if (!adding) setSelected(wall.id); }}><title>{wallName(wall.id)}</title></polyline>)}
            {layout.stairs.map((stair, i) => <polyline key={i} points={stair.points.map((p) => p.join(",")).join(" ")} fill="none"
              className={stair.needsReview ? "stroke-clay" : "stroke-accent"} strokeDasharray="4 3" strokeWidth="2" vectorEffect="non-scaling-stroke" />)}
            {layout.openings.map((opening, i) => <ellipse key={i} cx={opening.at[0]} cy={opening.at[1]} rx={0.005 / layout.aspect} ry={0.005}
              className={opening.wallId ? "fill-accent" : "fill-clay"}><title>{opening.kind}</title></ellipse>)}
            {start ? <ellipse cx={start[0]} cy={start[1]} rx={0.01 / layout.aspect} ry="0.01" className="fill-clay" /> : null}
          </svg>
        </figure>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-sm">Wall
          <select className={field} value={selected} onChange={(event) => setSelected(event.target.value)} disabled={adding || working}>
            <option value="">Choose a wall</option>
            {layout.walls.map((wall) => <option key={wall.id} value={wall.id}>{wallName(wall.id)}</option>)}
          </select>
        </label>
        <Button variant="secondary" disabled={!selected || adding || working} onClick={() => void edit({ op: "remove_wall", wallId: selected })}>Remove wall</Button>
        <Button variant="secondary" aria-pressed={adding} disabled={working} onClick={() => { setAdding(!adding); setStart(undefined); setMessage(""); }}>
          {adding ? "Cancel partition" : "Add partition"}
        </Button>
      </div>
      {adding ? <Notice>{start ? "Mark the other end of the partition." : "Mark the first end of the partition."}</Notice> : null}
      <p className="text-sm text-ink-muted" role="status">{message}</p>
      {layout.issues.length ? (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">{layout.issues.length} observations to review</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-muted">
            {layout.issues.map((issue, i) => <li key={i}>{issue.detail}</li>)}
          </ul>
        </details>
      ) : null}
    </>
  );
}
