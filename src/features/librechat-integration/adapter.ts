import { z } from "zod";
import { inferCategoryFromPrompt } from "@/lib/3d-engine/assembly-dispatcher";
import { resolveHeritageAssetRequest } from "@/lib/heritage/asset-resolver";
import { resolveCompetitionChatAction } from "@/lib/competition";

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

  if (!isModify) {
    const heritage = resolveHeritageAssetRequest(req.message);
    if (heritage.status === "resolved" && heritage.asset) {
      const artifactId = `heritage-${heritage.asset.id}-${req.conversationId.slice(0, 8)}`;
      return {
        ok: true,
        intent: "CREATE_ARTIFACT",
        replyText: `Loaded ${heritage.asset.name} (${heritage.asset.architecturalStyle ?? heritage.asset.category}, ${heritage.asset.editability}) from ${heritage.asset.source.attribution ?? heritage.asset.source.repository}.`,
        artifactEvent: {
          artifactId,
          title: heritage.asset.name,
          category: "architecture",
          viewerUrl: `/app/artifacts/${artifactId}`,
          mode: "CREATE_ARTIFACT",
        },
      };
    }
    if (heritage.status === "not-in-library") {
      return {
        ok: true,
        intent: "GENERAL_CHAT",
        replyText: heritage.message,
      };
    }

    const competition = resolveCompetitionChatAction(req.message);
    if (competition.handled) {
      if (competition.intent === "CREATE_ARTIFACT") {
        const artifactId = `comp-ifa2027-${req.conversationId.slice(0, 8)}`;
        return {
          ok: true,
          intent: "CREATE_ARTIFACT",
          replyText: competition.replyText,
          artifactEvent: {
            artifactId,
            title: competition.artifactTitle ?? "Competition Architectural Concept",
            category: "architecture",
            viewerUrl: `/app/artifacts/${artifactId}`,
            mode: "CREATE_ARTIFACT",
          },
        };
      }
      return {
        ok: true,
        intent: "GENERAL_CHAT",
        replyText: competition.replyText,
      };
    }

    const wantsArtifact =
      /\b(create|build|design|generate|model|render|make|draw|draft|reconstruct|villa|house|building|residence|temple|palace|pavilion|tower|courtyard|floor\s*plan|elevation|section|3d|car|vehicle|coupe|chair|table|sofa|furniture)\b/i.test(
        req.message,
      ) && !/^(hi|hello|hey|yo|sup|thanks|thank you|ok|okay|bye)\b[!.?]*$/i.test(req.message.trim());

    if (!wantsArtifact) {
      return {
        ok: true,
        intent: "GENERAL_CHAT",
        replyText: "Hello! How can I help with your architectural design, monument, or 3D project today?",
      };
    }
  }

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
