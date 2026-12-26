import { describe, expect, it } from "vitest";
import { UnifiedWebGLRenderer, UnsupportedWebGLError } from "@/lib/3d-engine/unified-renderer";

describe("Production WebGL Rendering Guardrails", () => {
  it("fails explicitly when WebGL/DOM is unavailable", () => {
    let caught: unknown;
    try {
      new UnifiedWebGLRenderer({ width: 1280, height: 720 });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(UnsupportedWebGLError);
  });
});
