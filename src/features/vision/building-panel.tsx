"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/misc";
import type { BuildingReport } from "@/lib/geometry/building";
import type { SketchModel } from "@/lib/vision/schemas";

const fieldClass = "w-full rounded-md border border-line bg-raised px-2 py-1.5 text-sm";
const ENCLOSED = new Set(["polygon", "circle", "ellipse"]);

/** Scale and storey height for the model built from the sketch, and what the model had to assume or leave out. */
export function BuildingPanel({ model, report, onChange }: { model: SketchModel; report: BuildingReport; onChange(model: SketchModel): void }) {
  const rooms = model.spaces.filter((space) => ENCLOSED.has(space.shape.kind) && !/door|window|column|pillar|stair|step|ramp|pergola/i.test(space.type));
  const [spaceId, setSpaceId] = useState(model.calibration?.spaceId ?? rooms[0]?.id ?? "");
  const [axis, setAxis] = useState<"long" | "short">(model.calibration?.axis ?? "long");
  const [metres, setMetres] = useState(model.calibration ? String(model.calibration.metres) : "");
  const [storey, setStorey] = useState(model.storeyHeight ? String(model.storeyHeight) : "");
  const [message, setMessage] = useState("");

  function apply() {
    const length = metres.trim() ? Number(metres) : null;
    const height = storey.trim() ? Number(storey) : null;
    if (length !== null && !(length > 0 && length <= 2000)) return setMessage("Enter a length between 0 and 2000 m.");
    if (height !== null && !(height >= 2 && height <= 20)) return setMessage("Enter a storey height between 2 and 20 m.");
    if (length !== null && !spaceId) return setMessage("Choose the room the length belongs to.");
    setMessage("");
    onChange({
      ...model,
      calibration: length !== null ? { spaceId, axis, metres: length } : undefined,
      storeyHeight: height ?? undefined,
    });
  }

  return (
    <section className="grid gap-3" aria-label="Model scale">
      <div className="grid gap-2 rounded-lg border border-line p-3">
        <p className="text-sm font-medium text-ink">Known dimensions</p>
        <p className="text-xs text-ink-muted">One real length sets the scale for the whole plan. Leave it empty to keep a proportional model.</p>
        <div className="grid gap-2 sm:grid-cols-[1fr_8rem_7rem]">
          <label className="text-sm">Room
            <select className={fieldClass} value={spaceId} onChange={(e) => setSpaceId(e.target.value)}>
              {rooms.map((room) => <option key={room.id} value={room.id}>{room.label}{room.level ? ` · ${room.level}` : ""}</option>)}
            </select>
          </label>
          <label className="text-sm">Side
            <select className={fieldClass} value={axis} onChange={(e) => setAxis(e.target.value as "long" | "short")}>
              <option value="long">Longer side</option><option value="short">Shorter side</option>
            </select>
          </label>
          <label className="text-sm">Length (m)
            <input className={`${fieldClass} num`} type="number" inputMode="decimal" min="0" step="any" value={metres} onChange={(e) => setMetres(e.target.value)} />
          </label>
        </div>
        <label className="text-sm sm:max-w-48">Storey height (m)
          <input className={`${fieldClass} num`} type="number" inputMode="decimal" min="2" max="20" step="any" placeholder="Assumed 3.3"
            value={storey} onChange={(e) => setStorey(e.target.value)} />
        </label>
        {message ? <Notice tone="danger">{message}</Notice> : null}
        <Button size="sm" className="justify-self-start" onClick={apply}>Update model</Button>
      </div>
      <details className="rounded-lg border border-line p-3">
        <summary className="cursor-pointer text-sm font-medium">
          What the model assumes ({report.assumptions.length}){report.unplaced.length ? ` · left out (${report.unplaced.length})` : ""}
        </summary>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-muted">
          {report.placement.map((line, i) => <li key={`p${i}`}>{line}</li>)}
          {report.assumptions.map((line, i) => <li key={`a${i}`}>{line}</li>)}
          {report.unplaced.map((item) => <li key={`u${item.id}`}>{item.label}: {item.reason}</li>)}
        </ul>
      </details>
    </section>
  );
}
