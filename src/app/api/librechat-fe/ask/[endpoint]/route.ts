import { NextResponse } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import {
  appendChatMessage,
  createConversation,
  getActiveBranchMessages,
  getConversation,
} from "@/features/chat/store";
import { UUID_RE } from "@/features/projects/helpers";
import { handleLibreChatCompletions } from "@/features/librechat-integration/completions-handler";
import { buildProductionLibreChatDeps } from "@/features/librechat-integration/tool-deps";
import { forwardLibreChatWithTrustedIdentity } from "@/features/librechat-integration/proxy";
import { getConfiguredBridgeSecret } from "@/features/librechat-integration/bridge-secret";
import { registerActiveGeneration } from "@/features/librechat-integration/active-generations";
import { loadConfirmedDesignFacts } from "@/features/projects/specs";
import {
  classifyStreamCompletion,
  copyRoutingTraceHeaders,
  createSseLineParser,
  DEFAULT_VERIFIED_CHAT_MODEL_ID,
} from "@/lib/chat/execution-contract";
import {
  loadOrCreateTurnBrief,
  persistAssistantResponseSafely,
  updateAndPersistTurnBrief,
} from "@/lib/chat/turn-executor";
import { resolveEffectiveModelPreference } from "@/features/librechat-integration/model-preferences";
import { getCanonicalModelKey, resolveOpenRouterModel } from "@/lib/openrouter/registry";
import { resolveMemoryForgetTarget } from "@/lib/memory/engine";
import { deleteMemory, listMemories, memoryEnabled, processMemoryMessage, retrieveMemories } from "@/lib/memory/store";
import { retrieveScopedMemories, type ScopedMemoryRecord } from "@/lib/memory/conversation-memory";
import { extractUploadedFilesForAi, type IncomingFileAttachment } from "@/lib/files/ai-context";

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
    model?: string;
    reasoning_effort?: string;
    targetArtifactId?: string;
    files?: IncomingFileAttachment[];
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
  let conversationProjectId: string | undefined;
  if (!conversationId || conversationId === "new") {
    const created = await createConversation(supabase, {
      title: text.slice(0, 54),
    });
    if (!created) {
      return NextResponse.json({ error: "Failed to create conversation" }, { status: 500 });
    }
    conversationId = created.id;
  } else if (!UUID_RE.test(conversationId)) {
    return NextResponse.json({ error: "Invalid conversationId" }, { status: 400 });
  } else {
    const existing = await getConversation(supabase, conversationId);
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    conversationProjectId = existing.project_id ?? undefined;
  }

  const incomingFiles = Array.isArray(body.files) ? body.files : [];
  const hasIncomingImage = incomingFiles.some((f) => {
    const t = (f?.type ?? "").toLowerCase();
    const n = (f?.filename ?? "").toLowerCase();
    return (
      (t.startsWith("image/") && t !== "image/svg+xml") ||
      /\.(png|jpe?g|webp|gif|bmp)$/i.test(n)
    );
  });
  const precheckModel =
    body.model?.trim() || DEFAULT_VERIFIED_CHAT_MODEL_ID;
  const precheckEntry = resolveOpenRouterModel(precheckModel);
  if (hasIncomingImage && precheckEntry?.capabilities && !precheckEntry.capabilities.imageInput) {
    return NextResponse.json(
      {
        error: `Model "${precheckEntry.displayName}" does not support image input. Switch to a vision-capable model (such as Nemotron 3.5 Super VL) to analyze or build from images.`,
      },
      { status: 400 },
    );
  }
  const persistedAttachments = incomingFiles
    .filter((f) => typeof f?.file_id === "string" && f.file_id.trim())
    .map((f) => ({
      file_id: f.file_id!.trim(),
      filename: f.filename ?? f.file_id!.trim(),
      filepath: f.filepath ?? `/api/files?file_id=${encodeURIComponent(f.file_id!.trim())}`,
      type: f.type ?? "application/octet-stream",
    }));

  const [userMessage, activeBranch, memoryIsEnabled] = await Promise.all([
    appendChatMessage(supabase, {
      conversationId,
      role: "user",
      content: text,
      modelName: body.model?.trim() || null,
      ...(persistedAttachments.length > 0 ? { attachments: persistedAttachments } : {}),
    }),
    getActiveBranchMessages(supabase, conversationId).catch(() => []),
    memoryEnabled(supabase).catch(() => false),
  ]);

  let memoryContext: Awaited<ReturnType<typeof retrieveMemories>> = [];
  let memoryExcludedCount = 0;
  if (memoryIsEnabled) {
    const activeMemories = await listMemories(supabase, { status: "active", limit: 200 }).catch(() => []);
    const forgetTargetId = resolveMemoryForgetTarget({
      request: text,
      recentMessages: activeBranch
        .filter((message) => message.id !== userMessage?.id)
        .map((message) => message.content),
      memories: activeMemories,
    });
    if (forgetTargetId && !(await deleteMemory(supabase, forgetTargetId).catch(() => false))) {
      return NextResponse.json({ error: "Studio could not delete that memory. Please try again." }, { status: 500 });
    }
    const [, rawMemoryContext] = await Promise.all([
      userMessage
        ? processMemoryMessage(supabase, {
            text,
            conversationId,
            messageId: userMessage.id,
            userId: user.id,
            memoryIsEnabled,
          })
        : Promise.resolve(),
      retrieveMemories(supabase, text).catch(() => []),
    ]);
    const scopedRecords: ScopedMemoryRecord[] = rawMemoryContext.map((m) => {
      const rec = m as {
        id?: string;
        sourceConversationId?: string | null;
        conversationId?: string | null;
        category?: string;
        content?: string;
        source?: string;
        updatedAt?: string;
      };
      const convoOwner = rec.sourceConversationId ?? rec.conversationId ?? null;
      return {
        id: rec.id ?? "mem",
        userId: user.id,
        scope: convoOwner ? "conversation" : "global",
        conversationId: convoOwner,
        category: "fact",
        content: rec.content ?? "",
        source: rec.source ?? "memory_engine",
        updatedAt: rec.updatedAt ?? new Date().toISOString(),
      };
    });
    const scopedResult = retrieveScopedMemories({
      userId: user.id,
      conversationId,
      allRecords: scopedRecords,
    });
    const allowedIds = new Set([
      ...scopedResult.globalMemories.map((m) => m.id),
      ...scopedResult.conversationMemories.map((m) => m.id),
    ]);
    memoryExcludedCount = scopedResult.excludedCount;
    memoryContext = rawMemoryContext.filter((m) =>
      allowedIds.has((m as { id?: string }).id ?? "mem"),
    );
  }

  const branchMessages =
    activeBranch.length > 0
      ? activeBranch.map((m) => ({
          role: m.role,
          content: m.content,
        }))
      : [{ role: "user" as const, content: text }];
  const lastBranch = branchMessages[branchMessages.length - 1];
  if (
    activeBranch.length > 0 &&
    (!lastBranch || lastBranch.role !== "user" || lastBranch.content !== text)
  ) {
    branchMessages.push({ role: "user", content: text });
  }

  const generation = registerActiveGeneration(user.id, conversationId, request.signal);
  const [confirmedFacts, conversationBrief, effectivePreference] = await Promise.all([
    conversationProjectId
      ? loadConfirmedDesignFacts(supabase, conversationProjectId, user.id).catch(() => [])
      : Promise.resolve([]),
    loadOrCreateTurnBrief(supabase, {
      conversationId,
      userId: user.id,
      latestUserMessage: text,
    }),
    resolveEffectiveModelPreference(supabase, {
      conversationId,
      projectId: conversationProjectId,
    }).catch(() => null),
  ]);
  const designDecisions = confirmedFacts
    .slice(0, 24)
    .map((f) => `${f.label}: ${f.value}${f.unit ? ` ${f.unit}` : ""}`);

  const explicitModel = body.model?.trim();
  const prefModelEntry = effectivePreference
    ? resolveOpenRouterModel(effectivePreference.modelName)
    : null;
  const resolvedModel =
    explicitModel ||
    (prefModelEntry && prefModelEntry.openrouterModelId
      ? prefModelEntry.openrouterModelId
      : DEFAULT_VERIFIED_CHAT_MODEL_ID);
  const targetModelEntry = resolveOpenRouterModel(resolvedModel);
  const targetCanonicalKey = targetModelEntry ? getCanonicalModelKey(targetModelEntry) : null;
  const explicitEffort = body.reasoning_effort?.trim();
  // Never leak another model's saved effort: look up thinkingByModel for the target model only.
  const effectiveEffort =
    explicitEffort ||
    (targetCanonicalKey ? effectivePreference?.thinkingByModel?.[targetCanonicalKey] : undefined) ||
    targetModelEntry?.defaultEffort;

  const extractedFiles =
    incomingFiles.length > 0
      ? await extractUploadedFilesForAi({
          userId: user.id,
          files: incomingFiles,
          supportsImageInput: Boolean(targetModelEntry?.capabilities?.imageInput),
        })
      : { textBlocks: [], imageParts: [], summary: [] };

  const enrichedBranchMessages: Array<{
    role: string;
    content: string | Array<{ type: string; text?: string; image_url?: { url: string } }>;
  }> = branchMessages.map((m) => ({ role: m.role, content: m.content }));

  if (extractedFiles.textBlocks.length > 0 || extractedFiles.imageParts.length > 0) {
    const fileContextPrefix = extractedFiles.textBlocks.join("\n\n");
    const lastUserIdx = (() => {
      for (let i = enrichedBranchMessages.length - 1; i >= 0; i -= 1) {
        if (enrichedBranchMessages[i].role === "user") return i;
      }
      return -1;
    })();
    if (lastUserIdx >= 0) {
      const existingText = String(enrichedBranchMessages[lastUserIdx].content ?? "");
      const combinedText = fileContextPrefix
        ? `${fileContextPrefix}\n\n${existingText}`
        : existingText;
      enrichedBranchMessages[lastUserIdx] = {
        role: "user",
        content:
          extractedFiles.imageParts.length > 0
            ? [{ type: "text", text: combinedText }, ...extractedFiles.imageParts]
            : combinedText,
      };
    }
  }

  const deps = buildProductionLibreChatDeps({
    supabase,
    userId: user.id,
    projectId: conversationProjectId,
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
        model: resolvedModel,
        reasoning_effort: effectiveEffort,
        stream: true,
        conversationId,
        projectId: conversationProjectId,
        designDecisions,
        conversationBrief: conversationBrief ?? undefined,
        targetArtifactId: body.targetArtifactId,
        memoryContext,
        messages: enrichedBranchMessages,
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

  const reader = upstream.body.getReader();
  const encoder = new TextEncoder();
  let accumulated = "";
  let finishReason: string | null = null;
  let persisted = false;

  const sseParser = createSseLineParser((payload) => {
    if (payload === "[DONE]") return;
    try {
      const parsed = JSON.parse(payload) as {
        choices?: Array<{ delta?: { content?: string }; finish_reason?: string | null }>;
      };
      const choice = parsed.choices?.[0];
      accumulated += choice?.delta?.content ?? "";
      if (choice?.finish_reason) finishReason = choice.finish_reason;
    } catch {
      // ignore malformed SSE frame
    }
  });

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        while (true) {
          if (generation.signal.aborted) {
            await reader.cancel().catch(() => {});
            break;
          }
          const { done, value } = await reader.read();
          if (done) break;
          if (generation.signal.aborted) {
            await reader.cancel().catch(() => {});
            break;
          }
          controller.enqueue(value);
          sseParser.push(value);
        }
        sseParser.flush();
        const interrupted = generation.signal.aborted || request.signal.aborted;
        if (!interrupted) {
          const outcome = classifyStreamCompletion({ visibleText: accumulated, finishReason });
          if (outcome.status === "truncated") {
            const note = `\n\n${outcome.notice}`;
            accumulated += note;
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({
                  choices: [{ index: 0, delta: { content: note }, finish_reason: "length" }],
                })}\n\n`,
              ),
            );
          } else if (outcome.status === "empty_length_truncated" || outcome.status === "empty_response") {
            accumulated = outcome.notice;
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({
                  choices: [{ index: 0, delta: { content: outcome.notice }, finish_reason: finishReason ?? "stop" }],
                })}\n\ndata: [DONE]\n\n`,
              ),
            );
          }
        }
        if (!persisted && accumulated.trim().length > 0) {
          persisted = await persistAssistantResponseSafely(supabase, {
            conversationId: conversationId!,
            content: accumulated,
            interrupted,
          });
          if (!interrupted) {
            await updateAndPersistTurnBrief(supabase, {
              userId: user.id,
              brief: conversationBrief,
              latestUserMessage: text,
              latestAssistantMessage: accumulated,
            });
          }
        }
        controller.close();
      } catch (err) {
        if (generation.signal.aborted) {
          if (!persisted && accumulated.trim().length > 0) {
            persisted = await persistAssistantResponseSafely(supabase, {
              conversationId: conversationId!,
              content: accumulated,
              interrupted: true,
            });
          }
          controller.close();
        } else {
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

  const responseHeaders = new Headers({
    "Content-Type": upstream.headers.get("Content-Type") ?? "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    "X-Studio-Conversation-Id": conversationId,
    "X-Studio-Memory-Scope": "global+conversation",
    "X-Studio-Memory-Excluded": String(memoryExcludedCount),
  });
  copyRoutingTraceHeaders(upstream.headers, responseHeaders);

  return new Response(stream, {
    status: upstream.status,
    headers: responseHeaders,
  });
}
