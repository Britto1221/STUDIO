// Local deterministic builder audit. Canvas drawing is stubbed, so this is not a visual fidelity test.
import { readFileSync, writeFileSync } from "node:fs";
import { loadMonumentScene } from "../src/lib/architecture/monument-scene.ts";
import { Mesh, InstancedMesh } from "three";

const context = new Proxy({}, { get: (_, key) => key === "measureText" ? () => ({ width: 100 }) : () => {} });
globalThis.document = { createElement: () => ({ getContext: () => context }) };
const level = process.argv[2] === "high" ? "high" : "low";
const catalogue = JSON.parse(readFileSync("src/lib/architecture/data/monuments-of-india.json", "utf8"));
const results = [];
for (const { id } of catalogue) {
  try {
    const scene = await loadMonumentScene(id, level);
    results.push({ id, ok: true, ...scene.stats });
    const geometries = new Set();
    scene.root.traverse((node) => {
      if (node instanceof Mesh) geometries.add(node.geometry);
      if (node instanceof InstancedMesh) node.dispose();
    });
    for (const geometry of geometries) geometry.dispose();
  } catch (error) {
    results.push({ id, ok: false, error: error instanceof Error ? error.message : String(error) });
  }
  if (globalThis.gc) globalThis.gc();
  if (results.length % 25 === 0) console.log(`Audited ${results.length}/${catalogue.length}`);
}
writeFileSync(`docs/monument-${level}-detail-audit.json`, `${JSON.stringify(results, null, 2)}\n`);
const failed = results.filter((result) => !result.ok);
console.log(`${results.length - failed.length}/${results.length} builders passed the ${level}-detail resource audit.`);
if (failed.length) { console.log(JSON.stringify(failed)); process.exitCode = 1; }
