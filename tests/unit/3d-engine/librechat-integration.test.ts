import { describe, expect, it } from "vitest";
import { routeLibreChatToStudio } from "@/features/librechat-integration/adapter";

describe("LibreChat-to-Studio Integration Adapter", () => {
  it("routes a creation request to CREATE_ARTIFACT with viewerUrl", () => {
    const res = routeLibreChatToStudio({
      userId: "user-1",
      conversationId: "conv-12345678",
      message: "Create a contemporary architectural pavilion",
    });
    expect(res.ok).toBe(true);
    expect(res.intent).toBe("CREATE_ARTIFACT");
    expect(res.artifactEvent?.category).toBe("architecture");
    expect(res.artifactEvent?.viewerUrl).toBe("/app/artifacts/studio-conv-123");
  });

  it("preserves explicit targetArtifactId for MODIFY_ARTIFACT", () => {
    const res = routeLibreChatToStudio({
      userId: "user-1",
      conversationId: "conv-12345678",
      targetArtifactId: "art-999",
      message: "Make the roof wider",
    });
    expect(res.ok).toBe(true);
    expect(res.intent).toBe("MODIFY_ARTIFACT");
    expect(res.artifactEvent?.artifactId).toBe("art-999");
    expect(res.artifactEvent?.targetArtifactId).toBe("art-999");
  });

  it("rejects unauthenticated or empty requests", () => {
    const res = routeLibreChatToStudio({ userId: "", conversationId: "c1", message: "hi" });
    expect(res.ok).toBe(false);
    expect(res.error).toBe("INVALID_REQUEST");
  });
});
