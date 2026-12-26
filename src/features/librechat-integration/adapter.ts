import { z } from "zod";
import { inferCategoryFromPrompt } from "@/lib/3d-engine/assembly-dispatcher";

export const LibreChatBridgeRequest = z.object({
  userId: z.string().trim().min(1),
  conversationId: z.string().trim().min(1),
  projectId: z.string().trim().min(1).optional(),
  targetArtifactId: z.string().trim().min(1).optional(),
  message: z.string().trim().min(1),
});
export type LibreChatBridgeRequest = z.infer<typeof LibreChatBridgeRequest>;

export interface LibreChatArtifactEvent {
  artifactId: string;
  title: string;
  category: "vehicle" | "furniture" | "architecture";
  viewerUrl: string;
  mode: "CREATE_ARTIFACT" | "MODIFY_ARTIFACT";
  targetArtifactId?: string;
}

export interface LibreChatBridgeResponse {
  ok: boolean;
  intent: "CREATE_ARTIFACT" | "MODIFY_ARTIFACT" | "GENERAL_CHAT";
  replyText: string;
  artifactEvent?: LibreChatArtifactEvent;
  error?: string;
}

/**
 * Bridges an authenticated LibreChat custom-endpoint request into Studio's
 * architectural coordinator contract without exposing server-side secrets.
 */
export function routeLibreChatToStudio(raw: unknown): LibreChatBridgeResponse {
  const parsed = LibreChatBridgeRequest.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      intent: "GENERAL_CHAT",
      replyText: "Invalid LibreChat bridge request.",
      error: "INVALID_REQUEST",
    };
  }

  const req = parsed.data;
  const isModify = Boolean(req.targetArtifactId);
  const category = inferCategoryFromPrompt(req.message);
  const artifactId = req.targetArtifactId ?? `studio-${req.conversationId.slice(0, 8)}`;

  return {
    ok: true,
    intent: isModify ? "MODIFY_ARTIFACT" : "CREATE_ARTIFACT",
    replyText: isModify
      ? `Updated artifact ${artifactId} (${category}).`
      : `Prepared ${category} artifact ${artifactId}.`,
    artifactEvent: {
      artifactId,
      title: req.message.slice(0, 60),
      category,
      viewerUrl: `/app/artifacts/${artifactId}`,
      mode: isModify ? "MODIFY_ARTIFACT" : "CREATE_ARTIFACT",
      ...(req.targetArtifactId ? { targetArtifactId: req.targetArtifactId } : {}),
    },
  };
}
