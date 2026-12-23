import { describe, expect, it, vi } from "vitest";
import { formatImperialOutput, parseFeetInches } from "@/lib/calc/units";
import { runCalculatorBlock, SUPPORTED_CALCULATOR_SLUGS } from "@/lib/chat/calc-runner";
import { checkFileBytes } from "@/lib/security/file-signature";
import { GET as healthGet } from "@/app/api/health/route";
import { DELETE as deleteConv, PATCH as patchConv } from "@/app/api/conversations/route";

vi.mock("@/lib/env", () => ({
  aiConfig: () => ({ enabled: false }),
  isSupabaseConfigured: () => true,
}));
vi.mock("@/lib/supabase/server", () => ({
  currentUser: async () => ({ id: "owner-1" }),
  supabaseServer: async () => ({}),
}));

describe("chat calculator runners, units, upload checks, and API guards", () => {
  it("runs every supported chat calculator slug successfully with valid defaults", () => {
    for (const slug of SUPPORTED_CALCULATOR_SLUGS) {
      const block = runCalculatorBlock(slug);
      expect(block, `Expected calculator ${slug} to return a block`).not.toBeNull();
      expect(block?.outcome.ok, `Expected ${slug} defaults to succeed`).toBe(true);
    }
    const scale = runCalculatorBlock("scale-change", { length: 100, fromScale: 100, toScale: 50 });
    expect(scale?.outcome.ok).toBe(true);
  });

  it("parses feet-and-inches strings without trailing quote while rejecting bare integers", () => {
    expect(parseFeetInches("5' 7")).toBeCloseTo(5 * 304.8 + 7 * 25.4);
    expect(parseFeetInches("57")).toBeNull();
    const imperialArea = formatImperialOutput(100, "m²", (n) => n.toFixed(2), "100 m²");
    expect(imperialArea).toBe("1076.39 ft² (100 m²)");
    const imperialLen = formatImperialOutput(3200, "mm", (n) => n.toFixed(2), "3,200 mm");
    expect(imperialLen).toContain("10'-6\"");
    expect(imperialLen).toContain("(3,200 mm)");
  });

  it("validates markdown text samples for .md fallback", () => {
    const res = checkFileBytes(new TextEncoder().encode("# Studio notes\n- Keep setback 3m"), "text/markdown", 32);
    expect(res).toEqual({ ok: true, mime: "text/markdown" });
  });

  it("validates /api/conversations PATCH & DELETE inputs and returns /api/health", async () => {
    const health = healthGet();
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ ok: true, service: "studio", configured: { supabase: true, ai: false } });

    const badPatch = await patchConv(new Request("http://localhost/api/conversations", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: "not-a-uuid", title: 123 }),
    }));
    expect(badPatch.status).toBe(400);

    const badDelete = await deleteConv(new Request("http://localhost/api/conversations?id=not-a-uuid", {
      method: "DELETE",
    }));
    expect(badDelete.status).toBe(400);
  });
});
