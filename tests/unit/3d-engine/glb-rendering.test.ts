import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("Phase 2 — Local GLB Fixture Integrity", () => {
  it("verifies local kenney-tree.glb binary header and non-empty payload", () => {
    const treePath = join(process.cwd(), "public", "studio-assets", "kenney-tree.glb");
    const buf = readFileSync(treePath);
    expect(buf.byteLength).toBe(6852);
    // glTF binary magic header "glTF" (0x46546C67)
    expect(buf.subarray(0, 4).toString("ascii")).toBe("glTF");
  });
});
