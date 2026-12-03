"use client";

import { useState } from "react";
import { Check, Download, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Notice } from "@/components/ui/misc";
import { ELEMENT_SHAPES, type ElementShape, type SketchModel, type SketchSpace } from "@/lib/vision/schemas";
import { convertShape, describeShape, PROVENANCE_LABELS, sketchSvg } from "@/lib/vision/sketch-model";
import { cn } from "@/lib/utils";

const SHAPE_LABELS: Record<ElementShape["kind"], string> = {
  polygon: "Outline", circle: "Circle", ellipse: "Oval", arc: "Curve", polyline: "Line",
};
const fieldClass = "w-full rounded-md border border-line bg-raised px-2 py-1.5 text-sm";

/** Review and correct what was read from the sketches before it constrains a prompt. */
export function SketchModelPanel({ model, sources, onChange }: {
  model: SketchModel;
  sources: { index: number; name: string; url?: string }[];
  onChange(model: SketchModel): void;
}) {
  const withSpaces = sources.filter((s) => model.spaces.some((space) => space.source === s.index));
  const [active, setActive] = useState(withSpaces[0]?.index ?? 0);
  const [selected, setSelected] = useState<string>();
  const [aspect, setAspect] = useState(4 / 3);
  const source = sources.find((s) => s.index === active);
  const spaces = model.spaces.filter((space) => space.source === active);
  const patch = (id: string, change: Partial<SketchSpace>) =>
    onChange({ ...model, spaces: model.spaces.map((space) => space.id === id ? { ...space, ...change } : space) });

  function download() {
    const blob = new Blob([sketchSvg(model, active, aspect)], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    const link = Object.assign(document.createElement("a"), { href: url, download: `sketch-model-${active + 1}.svg` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section className="grid gap-3" aria-label="Sketch model">
      <p className="text-sm text-ink-muted">
        What was read from your sketches. Solid outlines were drawn; dashed ones are interpretations. Elements you confirm or that
        were seen in the sketch are kept in the prompt with their shape: curves stay curved.
      </p>
      {!model.hasScale && <Notice>No scale or written dimension was found, so only proportions are known. Measurements are left unspecified.</Notice>}
      {withSpaces.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Source">
          {withSpaces.map((s) => <Button key={s.index} size="sm" variant={s.index === active ? "primary" : "secondary"} aria-pressed={s.index === active}
            onClick={() => setActive(s.index)}>{s.name}</Button>)}
        </div>
      )}
      {source?.url ? (
        <div className="relative overflow-hidden rounded-lg border border-line bg-surface">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={source.url} alt={`${source.name} with the extracted outlines`} className="block h-auto w-full"
            onLoad={(event) => setAspect(event.currentTarget.naturalWidth / Math.max(1, event.currentTarget.naturalHeight))} />
          <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
            {spaces.map((space) => <Outline key={space.id} space={space} aspect={aspect} active={space.id === selected} onSelect={() => setSelected(space.id)} />)}
          </svg>
        </div>
      ) : null}
      <ul className="grid gap-2">
        {spaces.map((space) => (
          <li key={space.id} className={cn("grid gap-2 rounded-lg border p-3", space.id === selected ? "border-accent" : "border-line")}
            onFocusCapture={() => setSelected(space.id)}>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={space.provenance === "confirmed" ? "accent" : space.provenance === "observed" ? "neutral" : "clay"}>{PROVENANCE_LABELS[space.provenance]}</Badge>
              <span className="text-xs text-ink-muted">{describeShape(space.shape)}{space.alsoIn.length ? ` · also in ${space.alsoIn.map((i) => `reference ${i + 1}`).join(", ")}` : ""}</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-[1fr_9rem_9rem]">
              <label className="text-sm">Name
                <input className={fieldClass} value={space.label} maxLength={120} onChange={(e) => patch(space.id, { label: e.target.value || space.label })} />
              </label>
              <label className="text-sm">Shape
                <select aria-label="Shape" className={fieldClass} value={space.shape.kind}
                  onChange={(e) => patch(space.id, { shape: convertShape(space.shape, e.target.value as ElementShape["kind"]) })}>
                  {ELEMENT_SHAPES.map((kind) => <option key={kind} value={kind}>{SHAPE_LABELS[kind]}</option>)}
                </select>
              </label>
              <label className="text-sm">Level
                <input className={fieldClass} value={space.level} maxLength={60} placeholder="Unknown" onChange={(e) => patch(space.id, { level: e.target.value })} />
              </label>
            </div>
            {space.note ? <p className="text-xs text-ink-muted">{space.note}</p> : null}
            <div className="flex flex-wrap gap-2">
              {space.provenance !== "confirmed" && <Button size="sm" onClick={() => patch(space.id, { provenance: "confirmed" })}><Check aria-hidden /> Confirm</Button>}
              <Button size="sm" variant="ghost" onClick={() => onChange({ ...model, spaces: model.spaces.filter((s) => s.id !== space.id) })}>
                <Trash2 aria-hidden /> Remove
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {model.unresolved.length > 0 && (
        <details className="rounded-lg border border-line p-3">
          <summary className="cursor-pointer text-sm font-medium">Not shown in the sketches ({model.unresolved.length})</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-muted">{model.unresolved.map((item, i) => <li key={i}>{item}</li>)}</ul>
        </details>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" onClick={download} disabled={!spaces.length}><Download aria-hidden /> Download SVG redraw</Button>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={model.reviewed} onChange={(e) => onChange({ ...model, reviewed: e.target.checked })} />
          I have checked these outlines
        </label>
      </div>
    </section>
  );
}

function Outline({ space, aspect, active, onSelect }: { space: SketchSpace; aspect: number; active: boolean; onSelect(): void }) {
  const { shape } = space;
  const tentative = space.provenance === "inferred" || space.provenance === "suggested" || space.provenance === "unknown";
  const colour = space.provenance === "confirmed" ? "var(--accent)" : tentative ? "var(--clay)" : "#2d6cdf";
  const common = {
    vectorEffect: "non-scaling-stroke" as const, stroke: colour, strokeWidth: active ? 4 : 2.5, fill: colour, fillOpacity: shape.kind === "polygon" || shape.kind === "circle" || shape.kind === "ellipse" ? 0.12 : 0,
    strokeDasharray: tentative ? "6 4" : undefined, className: "pointer-events-auto cursor-pointer", onClick: onSelect,
  };
  if ((shape.kind === "circle" || shape.kind === "ellipse") && shape.center && shape.radiusX) {
    // The overlay stretches 0..100 over both axes. A circle's radius is a fraction of the image width,
    // so in height units it is scaled by the aspect ratio to stay round on screen.
    return <ellipse cx={shape.center[0] * 100} cy={shape.center[1] * 100} rx={shape.radiusX * 100}
      ry={(shape.kind === "circle" ? shape.radiusX * aspect : shape.radiusY ?? shape.radiusX) * 100} {...common} />;
  }
  const points = shape.points.map(([x, y]) => `${x * 100},${y * 100}`).join(" ");
  return shape.kind === "polygon" ? <polygon points={points} {...common} /> : <polyline points={points} {...common} fillOpacity={0} />;
}
