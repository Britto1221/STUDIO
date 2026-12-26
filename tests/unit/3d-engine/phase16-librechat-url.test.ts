import { describe, expect, it } from "vitest";
import { resolveLibreChatUrl } from "@/lib/librechat-url";

describe("Phase 1.6 — Production LIBRECHAT_URL Validation", () => {
  it("uses localhost:3080 in development when unset", () => {
    expect(resolveLibreChatUrl(undefined, "development")).toEqual({
      ok: true,
      url: "http://localhost:3080",
    });
  });

  it("rejects missing LIBRECHAT_URL in production", () => {
    const res = resolveLibreChatUrl(undefined, "production");
    expect(res.ok).toBe(false);
  });

  it("rejects unsafe schemes and accepts valid https URLs", () => {
    expect(resolveLibreChatUrl("javascript:alert(1)", "production").ok).toBe(false);
    expect(resolveLibreChatUrl("https://chat.studio.example.com/", "production")).toEqual({
      ok: true,
      url: "https://chat.studio.example.com",
    });
  });
});
