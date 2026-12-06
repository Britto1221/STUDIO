import { describe, expect, it, vi } from "vitest";
import { Box3, InstancedMesh, Matrix4 } from "three";
import { compileAndInspectConstruction } from "@/lib/vision/pipeline";
import { buildReferenceScene } from "@/lib/geometry/reference-scene";
import { seatingCapacity } from "@/lib/geometry/component-schema";
import { exportModelGlb } from "@/features/vision/export/model";
import { stressBenchmarks } from "../../fixtures/architecture/stress";

describe("open-ended architectural stress programs (no typology generators)", () => {
  for (const benchmark of stressBenchmarks) {
    it(`compiles, self-inspects, builds Three.js scene, and exports binary GLB for ${benchmark.id}`, async () => {
      const result = compileAndInspectConstruction(benchmark.plan, 0);
      expect(result.issues).toEqual([]);
      expect(result.ok).toBe(true);
      if (!result.ok) return;

      expect(result.inspection.ok, JSON.stringify(result.inspection.findings)).toBe(true);
      expect(result.inspection.counts.error).toBe(0);

      if (benchmark.expectSeats) {
        const seats = (result.geometry.forms ?? []).reduce((sum, f) =>
          sum + (f.kind === "component" && f.component.type === "seating" ? seatingCapacity(f.component) : 0), 0);
        expect(seats).toBeGreaterThanOrEqual(benchmark.expectSeats);
      }

      const scene = buildReferenceScene(result.geometry, { textures: false });
      const bounds = new Box3().setFromObject(scene.object);
      expect(bounds.isEmpty()).toBe(false);

      if (benchmark.expectInstanced) {
        const instanced: InstancedMesh[] = [];
        scene.object.traverse((node) => { if (node instanceof InstancedMesh) instanced.push(node); });
        expect(instanced.length).toBeGreaterThan(0);
        const frames = instanced.filter((mesh) => mesh.userData.kind === "seat" && mesh.userData.slot === "metal");
        if (benchmark.expectSeats) expect(frames.length).toBeGreaterThan(0);
        for (const frame of frames) {
          const upholstery = instanced.find((mesh) => mesh.userData.id === frame.userData.id && mesh.userData.slot === "accent");
          expect(upholstery?.count).toBe(frame.count);
          expect(upholstery?.material).not.toBe(frame.material);
          const framePlacement = new Matrix4(), seatPlacement = new Matrix4();
          frame.getMatrixAt(frame.count - 1, framePlacement);
          upholstery!.getMatrixAt(frame.count - 1, seatPlacement);
          expect(framePlacement.elements).toEqual(seatPlacement.elements);
        }
      }

      vi.stubGlobal("FileReader", class {
        result: ArrayBuffer | null = null;
        onloadend?: () => void;
        readAsArrayBuffer(blob: Blob) {
          void blob.arrayBuffer().then((buffer) => { this.result = buffer; this.onloadend?.(); });
        }
      });
      try {
        const glb = await exportModelGlb(result.geometry);
        const bytes = new Uint8Array(await glb.arrayBuffer());
        expect(bytes.byteLength).toBeGreaterThan(200);
        expect(String.fromCharCode(...bytes.slice(0, 4))).toBe("glTF");
      } finally {
        vi.unstubAllGlobals();
      }
    });
  }
});
