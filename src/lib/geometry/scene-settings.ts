import { z } from "zod";

export const ReferenceViewId = z.enum([
  "perspective", "orthographic", "top", "bottom", "axonometric", "interior", "front", "rear", "left", "right",
  "isometric", "aerial", "human-eye", "section", "sectional-perspective",
]);

export const LightingPreset = z.enum(["daylight", "golden-hour", "overcast", "twilight", "interior", "studio"]);
export type LightingPreset = z.infer<typeof LightingPreset>;

export const CameraComposition = z.object({
  azimuthDeg: z.number().min(-180).max(360).optional(),
  elevationDeg: z.number().min(-75).max(75).optional(),
  eyeHeightMetres: z.number().min(0.2).max(30).optional(),
  verticalFovDeg: z.number().min(24).max(70).optional(),
}).describe("Preferred view angles. Eye height and FOV for perspective only.");

export const SceneSettings = z.object({
  lightingPreset: LightingPreset.optional(),
  sunAzimuthDeg: z.number().min(-180).max(360).optional(),
  sunElevationDeg: z.number().min(2).max(88).optional(),
  exposure: z.number().min(0.4).max(1.8).optional(),
  preferredView: z.string().max(40).optional(),
  cameraComposition: CameraComposition.optional(),
});
export type SceneSettings = z.infer<typeof SceneSettings>;

// Saved models accept old view names so they remain readable. New plans and tools use supported views.
export const SceneSettingsInput = SceneSettings.extend({ preferredView: ReferenceViewId.optional() });
