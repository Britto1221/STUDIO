"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { Transform } from "@/lib/vision/schemas";

type Operation = Exclude<Transform["op"], "perspective">;
const operations: Record<Transform["op"], string> = {
  rotate: "Rotate",
  crop: "Crop",
  perspective: "Perspective correction",
  brightness_contrast: "Brightness and contrast",
  grayscale: "Grayscale",
  threshold: "Threshold",
  line_enhance: "Enhance lines",
  paper_cleanup: "Clean paper",
  denoise: "Reduce noise",
};
const field = "rounded-md border border-line bg-raised px-2 py-1.5 text-sm";

export function TransformControls({ transforms, onChange }: { transforms: Transform[]; onChange(transforms: Transform[]): void }) {
  const [operation, setOperation] = useState<Operation>("rotate");
  const [error, setError] = useState("");
  return (
    <>
      <form className="space-y-2" onSubmit={(event) => {
        event.preventDefault();
        if (transforms.length >= 50) return;
        const values = new FormData(event.currentTarget);
        const number = (name: string) => Number(values.get(name));
        let transform: Transform;
        switch (operation) {
          case "rotate": transform = { op: operation, degrees: number("degrees") }; break;
          case "crop": {
            const x = number("left") / 100, y = number("top") / 100;
            const w = number("width") / 100, h = number("height") / 100;
            if (x + w > 1.00001 || y + h > 1.00001) {
              setError("The crop exceeds the image. Reduce its width or height.");
              return;
            }
            transform = { op: operation, region: { x, y, w, h } };
            break;
          }
          case "brightness_contrast": transform = { op: operation, brightness: number("brightness"), contrast: number("contrast") }; break;
          case "grayscale": transform = { op: operation }; break;
          case "threshold": transform = { op: operation, level: number("level") }; break;
          case "line_enhance": transform = { op: operation, amount: number("amount") }; break;
          case "paper_cleanup": transform = { op: operation, strength: number("strength") }; break;
          case "denoise": transform = { op: operation, radius: number("radius") }; break;
        }
        setError("");
        onChange([...transforms, transform]);
      }}>
        <label className="flex flex-wrap items-center gap-2 text-sm">Adjustment
          <select aria-label="Adjustment" className={field} value={operation} onChange={(event) => { setOperation(event.target.value as Operation); setError(""); }}>
            {Object.entries(operations).filter(([op]) => op !== "perspective").map(([op, title]) => <option value={op} key={op}>{title}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap items-end gap-2" key={operation}>
          {operation === "rotate" && <Numeric name="degrees" label="Degrees clockwise" start={90} min={-360} max={360} />}
          {operation === "crop" && <>
            <Numeric name="left" label="Left (%)" start={0} min={0} max={99} step={0.1} />
            <Numeric name="top" label="Top (%)" start={0} min={0} max={99} step={0.1} />
            <Numeric name="width" label="Width (%)" start={100} min={0.1} max={100} step={0.1} />
            <Numeric name="height" label="Height (%)" start={100} min={0.1} max={100} step={0.1} />
          </>}
          {operation === "brightness_contrast" && <>
            <Numeric name="brightness" label="Brightness" start={0} min={-100} max={100} />
            <Numeric name="contrast" label="Contrast" start={15} min={-100} max={100} />
          </>}
          {operation === "threshold" && <Numeric name="level" label="Level" start={128} min={0} max={255} />}
          {operation === "line_enhance" && <Numeric name="amount" label="Strength" start={0.9} min={0} max={3} step={0.1} />}
          {operation === "paper_cleanup" && <Numeric name="strength" label="Strength" start={0.55} min={0} max={1} step={0.05} />}
          {operation === "denoise" && <Numeric name="radius" label="Radius" start={1} min={1} max={3} />}
          <Button type="submit" size="sm" disabled={transforms.length >= 50}>Apply adjustment</Button>
        </div>
        {error && <p role="status" className="text-sm text-danger">{error}</p>}
      </form>
      {!!transforms.length && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">Adjustment history</summary>
          <ol className="mt-2 space-y-1">
            {transforms.map(({ op }, i) => (
              <li key={`${op}-${i}`} className="flex flex-wrap items-center justify-between gap-1 text-sm">
                {i + 1}. {operations[op]}
                <Button size="sm" onClick={() => onChange(transforms.filter((_, index) => index !== i))}>Remove adjustment {i + 1}</Button>
              </li>
            ))}
          </ol>
        </details>
      )}
    </>
  );
}

function Numeric({ name, label, start, min, max, step = 1 }: {
  name: string; label: string; start: number; min: number; max: number; step?: number;
}) {
  return (
    <label className="space-y-1 text-sm">{label}
      <input className={`${field} block w-24`} name={name} type="number" required min={min} max={max} step={step} defaultValue={start} />
    </label>
  );
}
