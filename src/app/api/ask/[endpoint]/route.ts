import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import {
  appendChatMessage,
  createConversation,
  getConversationWithMessages,
  listArtifacts,
  saveArtifact,
} from "@/features/chat/store";
import { UUID_RE } from "@/features/projects/helpers";
import { handleLibreChatCompletions } from "@/features/librechat-integration/completions-handler";
import { buildProductionLibreChatDeps } from "@/features/librechat-integration/tool-deps";
import { forwardLibreChatWithTrustedIdentity } from "@/features/librechat-integration/proxy";
import {
  hasRemoteAbortSignal,
  registerActiveGeneration,
} from "@/features/librechat-integration/active-generations";
import {
  resolveEffectiveModelPreference,
  setConversationModelPreference,
} from "@/features/librechat-integration/model-preferences";
import { resolveOpenRouterModel } from "@/lib/openrouter/registry";
import { recordOpenRouterUsage } from "@/lib/openrouter/usage-accounting";
import { getConfiguredBridgeSecret } from "@/features/librechat-integration/bridge-secret";

const NO_PARENT = "00000000-0000-0000-0000-000000000000";

function infer3DCategory(prompt: string): "vehicle" | "furniture" | "architecture" {
  if (/\b(car|coupe|vehicle|sedan|suv|truck|sports car)\b/i.test(prompt)) return "vehicle";
  if (/\b(chair|sofa|table|desk|lamp|furniture|armchair|stool)\b/i.test(prompt)) return "furniture";
  return "architecture";
}

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const secret = getConfiguredBridgeSecret();
  if (!secret) {
    return NextResponse.json({ error: "Studio chat is not configured." }, { status: 503 });
  }

  let body: {
    text?: string;
    conversationId?: string;
    messageId?: string;
    parentMessageId?: string;
    overrideParentMessageId?: string;
    isRegenerate?: boolean;
    endpoint?: string;
    model?: string;
    reasoning_effort?: string;
    targetArtifactId?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const text = (body.text ?? "").trim();
  if (!text) {
    return NextResponse.json({ error: "Message text is required" }, { status: 400 });
  }

  const supabase = await supabaseServer();
  let conversationId = body.conversationId;
  let existingConvo: Awaited<ReturnType<typeof getConversationWithMessages>>["conversation"] = null;
  let priorMessages: Array<{ role: "user" | "assistant"; content: string }> = [];

  if (!conversationId || conversationId === "new") {
    const created = await createConversation(supabase, {
      title: text.slice(0, 54),
    });
    if (!created) {
      return NextResponse.json({ error: "Failed to create conversation" }, { status: 500 });
    }
    conversationId = created.id;
    existingConvo = created;
  } else if (!UUID_RE.test(conversationId)) {
    return NextResponse.json({ error: "Invalid conversationId" }, { status: 400 });
  } else {
    const loaded = await getConversationWithMessages(supabase, conversationId);
    if (!loaded.conversation) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    existingConvo = loaded.conversation;
    priorMessages = loaded.messages
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));
  }

  const resolvedPref = await resolveEffectiveModelPreference(supabase, {
    conversationId,
    projectId: existingConvo.project_id,
  });
  const selectedModel = body.model ?? resolvedPref.modelName;
  if (!resolveOpenRouterModel(selectedModel)) {
    return NextResponse.json(
      { error: `Unsupported model: ${selectedModel}` },
      { status: 400 },
    );
  }
  if (body.model && (resolvedPref.source !== "conversation" || resolvedPref.modelName !== body.model)) {
    const saved = await setConversationModelPreference(
      supabase,
      conversationId,
      body.model,
      body.reasoning_effort,
    );
    if (!saved.ok) {
      return NextResponse.json({ error: saved.error }, { status: 400 });
    }
  }

  const lastPrior = priorMessages[priorMessages.length - 1];
  const isRetryOfLastUser =
    Boolean(body.isRegenerate || body.overrideParentMessageId) &&
    lastPrior?.role === "user" &&
    lastPrior.content === text;

  const persistedUserMsg = isRetryOfLastUser
    ? null
    : await appendChatMessage(supabase, {
        conversationId,
        role: "user",
        content: text,
      });

  const userMessageId = persistedUserMsg?.id ?? body.messageId ?? randomUUID();
  const parentMessageId = body.parentMessageId ?? NO_PARENT;
  const assistantTempId = `${userMessageId}_`;

  const completionMessages = isRetryOfLastUser
    ? priorMessages
    : [...priorMessages, { role: "user" as const, content: text }];

  const generation = registerActiveGeneration(user.id, conversationId, request.signal, {
    messageId: userMessageId,
  });

  const deps = buildProductionLibreChatDeps({
    supabase,
    userId: user.id,
    projectId: existingConvo?.project_id ?? undefined,
    targetArtifactId: body.targetArtifactId,
    conversationId,
  });

  let upstream: Response;
  try {
    upstream = await forwardLibreChatWithTrustedIdentity({
      userId: user.id,
      bridgeSecret: secret,
      signal: generation.signal,
      body: {
        model: selectedModel,
        reasoning_effort: body.reasoning_effort,
        stream: true,
        conversationId,
        projectId: existingConvo?.project_id ?? undefined,
        targetArtifactId: body.targetArtifactId,
        messages: completionMessages,
      },
      handler: (req) => handleLibreChatCompletions(req, deps),
    });
  } catch (err) {
    generation.release();
    if (generation.signal.aborted) {
      return new Response(null, { status: 499 });
    }
    throw err;
  }

  if (!upstream.ok || !upstream.body) {
    generation.release();
    return upstream;
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const reader = upstream.body.getReader();
  let accumulated = "";
  let persisted = false;
  let usageInputTokens = 0;
  let usageOutputTokens = 0;
  let usageCostUsd: number | null = null;

  const userMessagePayload = {
    messageId: userMessageId,
    conversationId,
    parentMessageId,
    text,
    sender: "User",
    isCreatedByUser: true,
    createdAt: persistedUserMsg?.created_at ?? new Date().toISOString(),
  };

  const sseLine = (obj: unknown) => encoder.encode(`data: ${JSON.stringify(obj)}\n\n`);

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        controller.enqueue(
          sseLine({
            created: true,
            message: userMessagePayload,
          }),
        );

        const streamStartedAt = new Date().toISOString();
        let lastRemoteAbortCheck = 0;
        let remoteAborted = false;

        while (true) {
          if (generation.signal.aborted) {
            await reader.cancel().catch(() => {});
            break;
          }
          if (Date.now() - lastRemoteAbortCheck >= 350) {
            lastRemoteAbortCheck = Date.now();
            if (
              await hasRemoteAbortSignal(
                supabase,
                user.id,
                conversationId!,
                streamStartedAt,
                generation.generationId,
              )
            ) {
              remoteAborted = true;
              await reader.cancel().catch(() => {});
              break;
            }
          }
          const { done, value } = await reader.read();
          if (done) break;
          if (generation.signal.aborted) {
            await reader.cancel().catch(() => {});
            break;
          }

          const chunkText = decoder.decode(value, { stream: true });
          for (const line of chunkText.split("\n")) {
            if (!line.startsWith("data: ")) continue;
            const payload = line.slice(6).trim();
            if (payload === "[DONE]") continue;
            try {
              const parsed = JSON.parse(payload) as {
                choices?: Array<{ delta?: { content?: string } }>;
                usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
              };
              if (parsed.usage) {
                if (typeof parsed.usage.prompt_tokens === "number") {
                  usageInputTokens = parsed.usage.prompt_tokens;
                }
                if (typeof parsed.usage.completion_tokens === "number") {
                  usageOutputTokens = parsed.usage.completion_tokens;
                }
                if (typeof parsed.usage.cost === "number") {
                  usageCostUsd = parsed.usage.cost;
                }
              }
              const delta = parsed.choices?.[0]?.delta?.content ?? "";
              if (delta.length > 0) {
                accumulated += delta;
                controller.enqueue(
                  sseLine({
                    message: true,
                    text: accumulated,
                    messageId: assistantTempId,
                    parentMessageId: userMessageId,
                    conversationId,
                  }),
                );
              }
            } catch {
              // ignore partial JSON line
            }
          }
        }

        if (
          !persisted &&
          accumulated.trim().length > 0 &&
          !generation.signal.aborted &&
          !request.signal.aborted &&
          !remoteAborted
        ) {
          persisted = true;
          let finalContent = accumulated;

          // Persist a real Supabase artifact row for coordinator or live 3D/architectural responses
          const syntheticMatch = accumulated.match(/[/]app[/]artifacts[/](studio-[a-f0-9-]+)/i);
          const hasExistingArtifactLink = /[/]app[/]artifacts[/][A-Za-z0-9_-]+/.test(accumulated);
          const isLive3DRequest =
            !syntheticMatch &&
            !hasExistingArtifactLink &&
            /(?<![a-z0-9])(?:villa|house|building|pavilion|architecture|residence|car|coupe|vehicle|chair|sofa|table|3d|model|roof|exterior|scene)(?![a-z0-9])/i.test(
              text,
            );

          if (syntheticMatch || isLive3DRequest) {
            const [
              { ScenePlan },
              { IDENTITY_TRANSFORM, SCENE_COORDINATE_SYSTEM, SCENE_COORDINATE_UNITS, SceneManifest },
            ] = await Promise.all([
              import("@/lib/3d-engine/scene-plan"),
              import("@/lib/scene/manifest"),
            ]);
            const existingArtifacts = await listArtifacts(supabase, {
              conversationId: conversationId!,
              limit: 10,
            }).catch(() => []);
            const prevArtifact = body.targetArtifactId
              ? existingArtifacts.find((a) => a.id === body.targetArtifactId) ?? existingArtifacts[0]
              : existingArtifacts[0];
            const isRefinement =
              Boolean(body.targetArtifactId) ||
              (Boolean(prevArtifact) &&
                /\b(darker|refine|improve|modify|update|change|add|make)\b/i.test(text));
            const newArtifactId = randomUUID();
            const logicalArtifactId =
              isRefinement && prevArtifact
                ? ((prevArtifact.payload as { revisionMeta?: { logicalArtifactId?: string } })?.revisionMeta
                    ?.logicalArtifactId ?? prevArtifact.id)
                : newArtifactId;
            const revisionNumber = isRefinement && prevArtifact ? (prevArtifact.version ?? 1) + 1 : 1;
            const category = infer3DCategory(text);
            const prevPayload = (prevArtifact?.payload ?? null) as {
              scenePlan?: unknown;
              paintHex?: string;
            } | null;

            const darkRequested = /\b(dark|darker|charcoal|black|slate)\b/i.test(text);
            const paintHex = darkRequested
              ? "#1c2228"
              : (prevPayload?.paintHex ?? (category === "vehicle" ? "#1d4ed8" : "#4a5568"));

            const mappedCategory =
              category === "vehicle"
                ? "vehicle"
                : category === "furniture"
                  ? "product-visualization"
                  : "residential-architecture";
            const modelingStrategy =
              category === "architecture" ? "canonical-architecture" : "procedural-assembly";

            let resolvedPlan = isRefinement && prevPayload?.scenePlan
              ? ScenePlan.safeParse(prevPayload.scenePlan)
              : null;

            if (!resolvedPlan || !resolvedPlan.success) {
              resolvedPlan = ScenePlan.safeParse({
                category: mappedCategory,
                title: text.slice(0, 80),
                summary: text.slice(0, 300),
                environment: {
                  lightingPreset: /\b(studio|lighting)\b/i.test(text) ? "studio" : "daylight",
                  backgroundHex: "#e2e8f0",
                  groundPlane: true,
                },
                camera: { preferredView: "perspective", focalLengthMm: 35 },
                objects: [
                  {
                    id: `${category}-primary`,
                    name: text.slice(0, 60),
                    category,
                    modelingStrategy,
                    dimensionsMetres: category === "vehicle" ? [4.4, 1.35, 1.9] : [10, 6, 8],
                    position: [0, 0, 0],
                    rotationDeg: [0, 0, 0],
                    scale: [1, 1, 1],
                    material: darkRequested ? "dark-slate-finish" : "studio-pbr-finish",
                    subcomponents: [],
                    dependencies: [],
                    grounded: true,
                  },
                ],
                qualityRequirements: [],
              });
            }

            const scenePlanData = resolvedPlan.success ? resolvedPlan.data : null;
            const manifestData = scenePlanData
              ? SceneManifest.parse({
                  id: newArtifactId,
                  version: 1,
                  coordinateSystem: SCENE_COORDINATE_SYSTEM,
                  units: SCENE_COORDINATE_UNITS,
                  assets: scenePlanData.objects.map((obj) => {
                    const [w, h, d] = obj.dimensionsMetres;
                    return {
                      id: obj.id,
                      category: obj.category,
                      representation: "procedural-terrain",
                      transform: {
                        ...IDENTITY_TRANSFORM,
                        position: obj.position,
                        rotation: { order: "XYZ", unit: "deg", euler: obj.rotationDeg },
                        scale: obj.scale,
                      },
                      bounds: {
                        world: {
                          mode: "world",
                          unit: SCENE_COORDINATE_UNITS,
                          min: [obj.position[0] - w / 2, 0, obj.position[2] - d / 2],
                          max: [obj.position[0] + w / 2, h, obj.position[2] + d / 2],
                          size: [w, h, d],
                        },
                      },
                      provenance: "procedural",
                      exportable: false,
                      assetMetadata: { name: obj.name, tags: obj.subcomponents },
                      validationStatus: "valid",
                    };
                  }),
                  relationships: [],
                  environment: scenePlanData.environment,
                })
              : null;

            const savedArtifact = await saveArtifact(supabase, {
              id: newArtifactId,
              conversationId: conversationId!,
              projectId: existingConvo?.project_id ?? null,
              parentId: isRefinement && prevArtifact ? prevArtifact.id : null,
              kind: "3d_model",
              title: isRefinement && prevArtifact ? prevArtifact.title : text.slice(0, 60),
              summary: text.slice(0, 200),
              version: revisionNumber,
              payload: {
                category,
                prompt: text,
                paintHex,
                ...(scenePlanData ? { scenePlan: scenePlanData } : {}),
                ...(manifestData ? { manifest: manifestData } : {}),
                revisionMeta: { logicalArtifactId, revisionNumber },
              },
            }).catch(() => null);

            if (savedArtifact) {
              if (syntheticMatch) {
                finalContent = accumulated.replaceAll(syntheticMatch[1], savedArtifact.id);
              } else {
                finalContent = `${accumulated}\n\n[Open Artifact](/app/artifacts/${savedArtifact.id})`;
              }
            }
          }

          const savedAssistant = await appendChatMessage(supabase, {
            conversationId: conversationId!,
            role: "assistant",
            content: finalContent,
          });

          const nowIso = new Date().toISOString();
          controller.enqueue(
            sseLine({
              final: true,
              conversation: {
                conversationId,
                title: existingConvo?.title || text.slice(0, 54),
                endpoint: body.endpoint ?? "openAI",
                model: selectedModel,
                createdAt: existingConvo?.created_at ?? nowIso,
                updatedAt: nowIso,
              },
              requestMessage: userMessagePayload,
              responseMessage: {
                messageId: savedAssistant?.id ?? assistantTempId,
                conversationId,
                parentMessageId: userMessageId,
                text: finalContent,
                sender: "Studio",
                isCreatedByUser: false,
                createdAt: savedAssistant?.created_at ?? nowIso,
              },
            }),
          );

          await recordOpenRouterUsage(supabase, {
            requestId: assistantTempId,
            userId: user.id,
            conversationId: conversationId!,
            model: selectedModel,
            status: "completed",
            inputTokens: usageInputTokens,
            outputTokens: usageOutputTokens,
            providerCostUsd: usageCostUsd,
            costStatus: usageCostUsd !== null ? "confirmed" : "unavailable",
          });
        } else if (generation.signal.aborted || request.signal.aborted || remoteAborted) {
          await recordOpenRouterUsage(supabase, {
            requestId: assistantTempId,
            userId: user.id,
            conversationId: conversationId!,
            model: selectedModel,
            status: "cancelled",
            inputTokens: usageInputTokens,
            outputTokens: usageOutputTokens,
            providerCostUsd: usageCostUsd,
          });
        }

        controller.close();
      } catch (err) {
        if (generation.signal.aborted) {
          controller.close();
        } else {
          await recordOpenRouterUsage(supabase, {
            requestId: assistantTempId,
            userId: user.id,
            conversationId: conversationId!,
            model: selectedModel,
            status: "failed",
            inputTokens: usageInputTokens,
            outputTokens: usageOutputTokens,
            providerCostUsd: usageCostUsd,
            costStatus: usageCostUsd !== null ? "confirmed" : "unavailable",
          });
          controller.error(err);
        }
      } finally {
        generation.release();
      }
    },
    cancel() {
      generation.release();
      void reader.cancel().catch(() => {});
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
