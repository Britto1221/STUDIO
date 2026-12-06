import { z } from "zod";
import { CompiledPrompt, Depth, SessionState, TaskMode } from "@/lib/vision/schemas";

export const visionStages = ["input", "analysis", "clarify", "constraints", "prepare", "geometry", "prompt", "verify"] as const;
export const visionInput = z.object({
  title: z.string().trim().min(1).max(160),
  projectId: z.uuid().nullable(),
  instruction: z.string().max(4000),
  mode: TaskMode,
  depth: Depth,
  stage: z.enum(visionStages),
  state: SessionState,
});
export type VisionInput = z.infer<typeof visionInput>;

export const visionMime = z.enum(["image/png", "image/jpeg", "image/webp"]);
export const assetInput = z.object({
  role: z.enum(["source", "render", "reference"]),
  path: z.string().max(240),
  name: z.string().min(1).max(200),
  mime: visionMime,
  size: z.number().int().positive().max(25 * 1024 * 1024),
  width: z.number().int().positive().max(16384),
  height: z.number().int().positive().max(16384),
});
export type AssetInput = z.infer<typeof assetInput>;

export type VisionAsset = {
  id: string;
  role: AssetInput["role"];
  storage_path: string;
  name: string;
  mime: AssetInput["mime"];
  size_bytes: number;
  width: number | null;
  height: number | null;
  url: string | null;
};

export const versionInput = CompiledPrompt.safeExtend({
  concise: z.string().min(1).max(8000),
  detailed: z.string().min(1).max(20000),
  constraints: z.string().max(12000),
  negative: z.string().max(4000).nullable(),
  label: z.string().trim().max(120),
  edited: z.boolean(),
});
export type VisionVersion = {
  id: string;
  target: z.infer<typeof CompiledPrompt>["target"];
  label: string | null;
  concise: string;
  detailed: string;
  constraints_text: string;
  negative: string | null;
  edited: boolean;
  created_at: string;
};

export const visionTargets = {
  chatgpt: "ChatGPT",
  gemini: "Gemini",
  midjourney: "Midjourney",
  "sd-flux": "Stable Diffusion / FLUX",
  general: "General",
} as const;
