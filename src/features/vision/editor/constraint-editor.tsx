"use client";

import { useState, type PointerEvent } from "react";
import { Button } from "@/components/ui/button";
import type { Annotation, Element, ElementIntent, LengthUnit } from "@/lib/vision/schemas";
import { annotationPolygon, INTENT_COLOURS, INTENT_LABELS } from "@/lib/image-processing/masks";
import type { Pt } from "@/lib/image-processing/ops";
import { isSelfIntersecting, polygonArea } from "@/lib/geometry/validate";

type Props = {
  imageUrl: string;
  width: number;
  height: number;
  annotations: Annotation[];
  elements?: Element[];
  onChange(annotations: Annotation[]): void;
};
const fieldClass = "w-full rounded-md border border-line bg-raised px-2 py-1.5 text-sm";
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const point = (event: PointerEvent<HTMLDivElement>): Pt => {
  const rect = event.currentTarget.getBoundingClientRect();
  return [clamp((event.clientX - rect.left) / rect.width), clamp((event.clientY - rect.top) / rect.height)];
};
type History = { past: Annotation[][]; future: Annotation[][] };

export function ConstraintEditor({ imageUrl, width, height, annotations, elements = [], onChange }: Props) {
  const [selectedId, setSelectedId] = useState<string>();
  const [tool, setTool] = useState<Annotation["shape"] | null>(null);
  const [points, setPoints] = useState<Pt[]>([]);
  const [zoom, setZoom] = useState(100);
  const [show, setShow] = useState(true);
  const [history, setHistory] = useState<History>({ past: [], future: [] });
  const selected = annotations.find(({ id }) => id === selectedId);
  const validPolygon = points.length >= 3 && !isSelfIntersecting(points) && Math.abs(polygonArea(points)) > 0.00001;
  // Regions on this image only, once per element: a linked element shares its id with the other references.
  const suggested = elements.filter(({ id, region }, index) => region && region.w > 0 && region.h > 0 &&
    elements.findIndex((other) => other.id === id) === index && !annotations.some(({ elementId }) => elementId === id));

  function commit(next: Annotation[], record = true) {
    if (record) setHistory(({ past }) => ({ past: [...past.slice(-49), annotations], future: [] }));
    onChange(next);
  }
  function patch(change: Partial<Annotation>, record = true) {
    commit(annotations.map((annotation) => annotation.id === selectedId ? { ...annotation, ...change } : annotation), record);
  }
  // Text fields save as the user types; one undo step is recorded when the field gains focus.
  const snapshot = () => setHistory(({ past }) => ({ past: [...past.slice(-49), annotations], future: [] }));
  function start(shape: Annotation["shape"]) {
    setPoints([]);
    setTool(shape);
    setShow(true);
  }
  function add(shape: Annotation["shape"], selectedPoints: Pt[], element?: Element) {
    if (annotations.length >= 200) return;
    const annotation: Annotation = {
      id: crypto.randomUUID(), shape, points: selectedPoints, label: element?.label ?? "", elementId: element?.id ?? null,
      intent: "unspecified", note: "", dimension: null, hidden: false,
    };
    setSelectedId(annotation.id);
    setTool(null);
    setPoints([]);
    commit([...annotations, annotation]);
  }
  function undo() {
    const previous = history.past.at(-1);
    if (!previous) return;
    setHistory({ past: history.past.slice(0, -1), future: [annotations, ...history.future] });
    onChange(previous);
  }
  function redo() {
    const next = history.future[0];
    if (!next) return;
    setHistory({ past: [...history.past, annotations], future: history.future.slice(1) });
    onChange(next);
  }
  function addSuggested(element: Element) {
    if (!element.region) return;
    const { x, y, w, h } = element.region;
    add("rect", [[x, y], [clamp(x + w), clamp(y + h)]], element);
  }
  const draftRegion = tool === "rect" && points.length > 1 ? annotationPolygon({ shape: "rect", points }) : points;

  return (
    <section className="space-y-3" aria-label="Image constraints">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" aria-pressed={tool === "rect"} disabled={annotations.length >= 200} onClick={() => start("rect")}>Rectangle</Button>
        <Button size="sm" aria-pressed={tool === "polygon"} disabled={annotations.length >= 200} onClick={() => start("polygon")}>Polygon</Button>
        {tool && <Button size="sm" onClick={() => { setTool(null); setPoints([]); }}>Cancel selection</Button>}
        {tool === "polygon" && <Button size="sm" disabled={!validPolygon} onClick={() => add("polygon", points)}>Finish polygon</Button>}
        <Button size="sm" disabled={!history.past.length} onClick={undo}>Undo</Button>
        <Button size="sm" disabled={!history.future.length} onClick={redo}>Redo</Button>
        <Button size="sm" onClick={() => setShow((value) => !value)}>{show ? "Show original" : "Show annotations"}</Button>
        <label className="flex items-center gap-2 text-sm">Zoom
          <input type="range" className="min-h-10" min={100} max={300} step={25} value={zoom} onChange={(event) => setZoom(Number(event.target.value))} />
          <span>{zoom}%</span>
        </label>
      </div>
      {tool && (
        <p role="status" className="text-sm text-ink-muted">{tool === "rect"
          ? "Drag around an element or use Add centred rectangle."
          : "Select each corner, then finish the polygon."}</p>
      )}
      <div className="max-h-[32rem] overflow-auto rounded-md border border-line bg-surface" tabIndex={0}
        aria-label="Reference image viewport. Scroll to pan when zoomed in.">
        <div className={`relative select-none ${tool ? "cursor-crosshair touch-none" : ""}`} style={{ width: `${zoom}%` }}
          onPointerDown={(event) => {
            if (!tool || !event.isPrimary || event.button !== 0) return;
            const coordinate = point(event);
            if (tool === "polygon") {
              if (points.length < 64) setPoints([...points, coordinate]);
            } else {
              event.currentTarget.setPointerCapture(event.pointerId);
              setPoints([coordinate, coordinate]);
            }
          }}
          onPointerMove={(event) => {
            if (tool === "rect" && points.length && event.currentTarget.hasPointerCapture(event.pointerId))
              setPoints([points[0], point(event)]);
          }}
          onPointerCancel={() => { if (tool === "rect") setPoints([]); }}
          onPointerUp={(event) => {
            if (tool !== "rect" || !points.length || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
            const end = point(event);
            const [x, y] = points[0];
            if (Math.abs(x - end[0]) > 0.005 && Math.abs(y - end[1]) > 0.005) add("rect", [points[0], end]);
            else setPoints([]);
          }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imageUrl} width={width} height={height} alt="Original architecture reference" draggable={false} className="block h-auto w-full" />
          <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full">
            {show && annotations.filter(({ hidden }) => !hidden).map((annotation) => (
              <polygon key={annotation.id} vectorEffect="non-scaling-stroke" stroke={INTENT_COLOURS[annotation.intent]}
                strokeWidth={annotation.id === selectedId ? 4 : 2} fill={INTENT_COLOURS[annotation.intent]} fillOpacity={0.3}
                points={annotationPolygon(annotation).map(([x, y]) => `${100 * x},${100 * y}`).join(" ")}
                className={tool ? "" : "pointer-events-auto cursor-pointer"} onClick={() => setSelectedId(annotation.id)} />
            ))}
            {draftRegion.length > 0 && <polyline vectorEffect="non-scaling-stroke" stroke="#a24e36" strokeWidth={2} fill="none"
              points={draftRegion.map(([x, y]) => `${100 * x},${100 * y}`).join(" ")} />}
          </svg>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {annotations.map((annotation, index) => (
          <Button key={annotation.id} size="sm" aria-pressed={annotation.id === selectedId} onClick={() => setSelectedId(annotation.id)}>
            {annotation.label || `Region ${index + 1}`} · {INTENT_LABELS[annotation.intent]}
          </Button>
        ))}
        <Button size="sm" disabled={annotations.length >= 200} onClick={() => add("rect", [[0.25, 0.25], [0.75, 0.75]])}>Add centred rectangle</Button>
      </div>
      {suggested.length > 0 && (
        <details className="rounded-md border border-line p-3">
          <summary className="cursor-pointer text-sm font-medium">Suggested regions</summary>
          <div className="mt-2 flex flex-wrap gap-2">
            {suggested.map((element) => <Button key={element.id} size="sm" disabled={annotations.length >= 200}
              onClick={() => addSuggested(element)}>Add {element.label}</Button>)}
          </div>
        </details>
      )}
      {selected && (
        <div className="grid gap-3 rounded-md border border-line p-3 sm:grid-cols-2">
          <label className="text-sm">Element label
            <input className={fieldClass} value={selected.label} maxLength={120} onFocus={snapshot}
              onChange={(event) => patch({ label: event.target.value }, false)} />
          </label>
          <label className="text-sm">Treatment
            <select aria-label="Treatment" className={fieldClass} value={selected.intent} onChange={(event) => patch({ intent: event.target.value as ElementIntent })}>
              {Object.entries(INTENT_LABELS).map(([intent, label]) => <option key={intent} value={intent}>{label}</option>)}
            </select>
          </label>
          <label className="text-sm">Notes
            <textarea className={fieldClass} value={selected.note} maxLength={500} onFocus={snapshot}
              onChange={(event) => patch({ note: event.target.value }, false)} />
          </label>
          <div className="flex items-start gap-1">
            <label className="min-w-0 flex-1 text-sm">Confirmed dimension
              <input className={fieldClass} type="number" min="0" step="any" key={`${selected.id}-${selected.dimension?.value}`}
                defaultValue={selected.dimension?.value} onBlur={(event) => {
                  const value = event.target.valueAsNumber;
                  if (!event.target.value && selected.dimension) patch({ dimension: null });
                  else if (Number.isFinite(value) && value > 0 && value !== selected.dimension?.value)
                    patch({ dimension: { value, unit: selected.dimension?.unit ?? "m", source: "user" } });
                }} />
            </label>
            <label className="text-sm">Unit
              <select aria-label="Unit" className={fieldClass} disabled={!selected.dimension} value={selected.dimension?.unit ?? "m"}
                onChange={(event) => {
                  if (selected.dimension) patch({ dimension: { ...selected.dimension, unit: event.target.value as LengthUnit, source: "user" } });
                }}>
                {["mm", "cm", "m", "in", "ft"].map((unit) => <option key={unit}>{unit}</option>)}
              </select>
            </label>
          </div>
          <details className="sm:col-span-2">
            <summary className="cursor-pointer text-sm font-medium">Adjust region coordinates</summary>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {selected.points.map((coordinate, index) => coordinate.map((value, axis) => (
                <label className="text-sm" key={`${index}-${axis}`}>
                  Point {index + 1} {axis === 0 ? "left" : "top"} (%)
                  <input type="number" className={fieldClass} min={0} max={100} step={0.1}
                    key={`${selected.id}-${value}`} defaultValue={Math.round(value * 1000) / 10}
                    onBlur={(event) => {
                      if (!Number.isFinite(event.target.valueAsNumber)) return;
                      const amount = clamp(event.target.valueAsNumber / 100);
                      if (Math.abs(amount - value) < 0.00051) return;
                      const next = selected.points.map((p, i): Pt => i !== index ? p : axis === 0 ? [amount, p[1]] : [p[0], amount]);
                      if (selected.shape === "polygon" && (isSelfIntersecting(next) || Math.abs(polygonArea(next)) < 0.00001)) {
                        event.target.value = String(Math.round(value * 1000) / 10);
                        return;
                      }
                      patch({ points: next });
                    }} />
                </label>
              )))}
            </div>
          </details>
          <div className="flex gap-2 sm:col-span-2">
            <Button size="sm" onClick={() => patch({ hidden: !selected.hidden })}>{selected.hidden ? "Show region" : "Hide region"}</Button>
            <Button size="sm" variant="danger" onClick={() => commit(annotations.filter(({ id }) => id !== selectedId))}>Remove region</Button>
          </div>
        </div>
      )}
    </section>
  );
}

export default ConstraintEditor;
