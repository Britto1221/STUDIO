import JSZip from "jszip";
import { expect, it } from "vitest";
import { buildRenderingPackage } from "@/features/vision/export/package";

it("exports prompt files and keeps colliding attachment names inside references", async () => {
  const archive = await buildRenderingPackage({
    title: "Library",
    files: [
      { name: "../line-art.png", blob: new Blob(["first"]) },
      { name: "line-art.png", blob: new Blob(["second"]) },
    ],
    prompt: { target: "chatgpt", concise: "Prompt", detailed: "Detailed prompt", constraints: "Keep roof.", negative: null, assumptions: "", missing: [] },
    spec: null,
    answers: {},
    analysis: null,
  });
  const zip = await JSZip.loadAsync(await archive.arrayBuffer());
  expect(await zip.file("enhanced-prompt.txt")?.async("text")).toBe("Detailed prompt");
  expect(await zip.file("references/line-art.png")?.async("text")).toBe("first");
  expect(await zip.file("references/line-art-2.png")?.async("text")).toBe("second");
  expect(zip.file("line-art.png")).toBeNull();
});
