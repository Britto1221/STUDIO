import { describe, expect, it } from "vitest";
import { parseUniversalBrief } from "@/lib/universal-architecture/brief-parser";

describe("Universal Architectural 3D Brief Parser", () => {
  it("parses explicit dimensions, floors, materials, and atmosphere", () => {
    const res = parseUniversalBrief(
      "2-storey contemporary concrete and timber residence on 12m × 18m plot with courtyard pool at daylight",
    );
    expect(res.typology).toBe("residence");
    expect(res.floors).toBe(2);
    expect(res.widthM).toBe(12);
    expect(res.depthM).toBe(18);
    expect(res.primaryMaterial).toBe("timber");
    expect(res.accentMaterial).toBe("concrete");
    expect(res.hasCourtyard).toBe(true);
    expect(res.hasPool).toBe(true);
    expect(res.atmosphere).toBe("daylight");
  });

  it("classifies diverse building types without forcing a single template", () => {
    expect(parseUniversalBrief("18-storey glass skyscraper").typology).toBe("office_tower");
    expect(parseUniversalBrief("18-storey glass skyscraper").floors).toBe(18);
    expect(parseUniversalBrief("Contemporary marble mosque with minarets").typology).toBe("mosque");
    expect(parseUniversalBrief("Open-air sports stadium for 40,000").typology).toBe("stadium");
    expect(parseUniversalBrief("Modern stone museum with atrium").typology).toBe("museum");
    expect(parseUniversalBrief("G+3 brick school campus").floors).toBe(4);
  });

  it("records explicit assumptions when dimensions or floors are omitted", () => {
    const res = parseUniversalBrief("Modern museum");
    expect(res.assumptions.length).toBeGreaterThanOrEqual(2);
  });
});
