import { M, onionDome } from "./vendor/monuments/helpers.js";
import { Form, type Form as CanonicalForm } from "@/lib/geometry/form-schema";

/** Execute the pinned upstream Taj dome builder and retain its triangles in a canonical mesh. */
export function buildTajDome(input: { id: string; radius: number; center: [number, number]; base: number }): CanonicalForm {
  if (!Number.isFinite(input.radius) || input.radius <= 0 || input.radius > 10_000) throw new Error("Dome radius must be positive and at most 10,000 m.");
  // These are the exact options used by the upstream Taj Mahal builder. Its separate crown and
  // neck details are not part of this mesh and must not be claimed as included.
  const dome = onionDome(input.radius, M.marble, { crown: false, neck: false });
  const geometry = dome.geometry;
  const position = geometry.getAttribute("position");
  const vertices: [number, number, number][] = [];
  for (let i = 0; i < position.count; i++) vertices.push([
    input.center[0] + position.getX(i), input.center[1] - position.getZ(i), position.getY(i),
  ]);
  const indices = Array.from(geometry.index?.array ?? []);
  geometry.dispose();
  return Form.parse({ kind: "mesh", id: input.id, label: "Taj Mahal dome shell", role: "dome", base: input.base,
    provenance: "derived", sourceProgram: "monuments-of-india/taj-mahal/onionDome@367d134e", vertices, indices });
}
