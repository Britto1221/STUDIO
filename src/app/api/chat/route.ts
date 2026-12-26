import "server-only";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { Part } from "@google/genai";
import { aiConfig, isSupabaseConfigured } from "@/lib/env";
import { isAllowedSameOrigin } from "@/lib/security/origin";
import { checkFileBytes } from "@/lib/security/file-signature";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { budgetClaudeCall } from "@/lib/gemini/chat-budget";
import { claudeGenerateWithTools } from "@/lib/claude/tool-loop";
import { DEFAULT_CLAUDE_CONFIG } from "@/lib/claude/registry";
import { ArchitecturalDraft, chatToolDeclarations, executeArchitecturalTool, executeArchitecturalToolAsync, inspectToolModel, type ToolCallResult } from "@/lib/vision/tools";
import { AiError, canonicalJson } from "@/lib/gemini/policy";
import { Geometry, type SpecFact } from "@/lib/vision/schemas";
import { isReferenceView, type ReferenceView } from "@/lib/geometry/camera-views";
import { SpatialProgram } from "@/lib/vision/spatial-program";
import { ConstructionPlan, Programs } from "@/lib/vision/construction-schema";
import { stageSummary } from "@/lib/vision/reference-stages";
import { damagedText, decodeUtf8 } from "@/lib/chat/utf8";
import { inspectReferenceCoverage } from "@/lib/vision/reference-coverage";
import type { ArtifactRow } from "@/types/db";
import { appendChatMessage, createConversation, getArtifact, getConversation, listArtifacts, saveChatArtifactReply, type ArtifactWrite } from "@/features/chat/store";
import { loadConfirmedDesignFacts } from "@/features/projects/specs";
import { ChatAttachment, ChatTurnRequest, type ChatTurnResponse, type ToolCallSummary } from "@/lib/chat/schema";
import { runChatOrchestrator } from "@/lib/chat/orchestrator";
import { modelHistoryRequest, reviewModelHistory } from "@/lib/chat/model-history";
import { CHAT_AGENT_SYSTEM, REFERENCE_BUILD_SYSTEM } from "@/lib/chat/system-prompts";

export const maxDuration = 180;

function cleanTitleFromMessage(message: string): string {
  const firstLine = message.trim().split(/\r?\n/)[0] ?? "";
  const cleaned = firstLine.replace(/\s+/g, " ").trim();
  if (!cleaned) return "New conversation";
  return cleaned.length <= 54 ? cleaned : `${cleaned.slice(0, 51).trim()}...`;
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    if (!isAllowedSameOrigin(request)) {
      return NextResponse.json({ error: "This request must come from Studio." }, { status: 403 });
    }
    if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json") || !request.body) {
      return NextResponse.json({ error: "Use a JSON request body." }, { status: 400 });
    }
    if (Number(request.headers.get("content-length") ?? 0) > 4_400_000) {
      return NextResponse.json({ error: "This message is too large." }, { status: 413 });
    }
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 4_400_000) {
          await reader.cancel();
          return NextResponse.json({ error: "This message is too large." }, { status: 413 });
        }
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }
    body = JSON.parse(decodeUtf8(Buffer.concat(chunks, size)));
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const parsed = ChatTurnRequest.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid chat request." },
      { status: 400 },
    );
  }

  const req = parsed.data;
  if (damagedText(req.message)) return NextResponse.json({ error: "The message contains damaged text. Resend the original UTF-8 text." }, { status: 400 });
  let sourceMessageId: string | undefined;
  const imageParts: Part[] = [];
  function addImage(attachment: ChatAttachment) {
    const match = attachment.dataUrl?.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/);
    if (attachment.kind !== "image" || !match || attachment.mime !== match[1]) return "Chat accepts PNG, JPEG or WebP image attachments. Use Vision for other files.";
    const bytes = Buffer.from(match[2], "base64");
    if (bytes.length > 250_000 || bytes.toString("base64") !== match[2] || !checkFileBytes(bytes, match[1], bytes.length).ok)
      return "An image is invalid or larger than 250 KB. Use Vision for larger files.";
    imageParts.push({ text: `Reference image: ${attachment.name}\nZero-based source index: ${imageParts.length / 2}` }, { inlineData: { mimeType: match[1], data: match[2] } });
  }
  if (req.attachments.length > 4) return NextResponse.json({ error: "Attach up to four images." }, { status: 400 });
  for (const attachment of req.attachments) {
    const error = addImage(attachment);
    if (error) return NextResponse.json({ error }, { status: 400 });
  }
  const user = isSupabaseConfigured() ? await currentUser() : null;
  if (isSupabaseConfigured() && !user) {
    return NextResponse.json({ error: "Sign in to chat with Studio." }, { status: 401 });
  }

  const sb = user ? await supabaseServer() : null;
  let conversationId = req.conversationId ?? "";
  let conversationTitle = cleanTitleFromMessage(req.message);
  let projectId = req.projectId ?? null;
  let projectFacts: SpecFact[] = [];
  const ai = aiConfig();
  if (sb && user) {
    try {
      if (conversationId) {
        const conversation = await getConversation(sb, conversationId);
        if (!conversation) return NextResponse.json({ error: "This conversation is unavailable." }, { status: 404 });
        if (req.projectId !== undefined && projectId !== conversation.project_id) {
          return NextResponse.json({ error: "This conversation belongs to a different project." }, { status: 409 });
        }
        projectId = conversation.project_id;
        conversationTitle = conversation.title;
      }
      if (ai.enabled && projectId) projectFacts = await loadConfirmedDesignFacts(sb, projectId, user.id);
    } catch {
      return NextResponse.json({ error: "Could not load the conversation or its project specifications. Please retry." }, { status: 503 });
    }
  }
  let activeGeometry: typeof req.activeGeometry = req.activeGeometry;
  let activeArtifactTitle: string | undefined;
  let activeArtifact: ArtifactRow | null = null;
  let activeSourceMonument = false;

  if (sb && req.activeArtifactId) {
    activeArtifact = await getArtifact(sb, req.activeArtifactId);
    if (!activeArtifact || activeArtifact.kind !== "3d_model" || activeArtifact.conversation_id !== conversationId) {
      return NextResponse.json({ error: "This model is not available in this conversation." }, { status: 404 });
    }
  } else if (sb && conversationId) {
    const latest = await listArtifacts(sb, { kind: "3d_model", conversationId, limit: 1 });
    activeArtifact = latest[0] ?? null;
  }
  if (activeArtifact) {
    if (activeArtifact.payload.sourceMonument) {
      activeSourceMonument = true;
      activeArtifact = null;
    } else {
    const candidate = activeArtifact.payload.geometry ?? activeArtifact.payload;
    const parsedModel = Geometry.safeParse(candidate);
    if (!parsedModel.success) return NextResponse.json({ error: "The saved model could not be read." }, { status: 409 });
    activeGeometry = parsedModel.data;
    activeArtifactTitle = activeArtifact.title;
    }
  }

  if (sb) {
    if (!conversationId) {
      const created = await createConversation(sb, {
        title: conversationTitle,
        projectId,
      });
      if (!created) return NextResponse.json({ error: "Could not save this conversation. Your message was not sent; please try again." }, { status: 503 });
      conversationId = created.id;
      conversationTitle = created.title;
    }
    if (conversationId) {
      const savedUserMessage = await appendChatMessage(sb, {
        conversationId,
        role: "user",
        content: req.message,
        attachments: req.attachments,
      });
      if (!savedUserMessage) return NextResponse.json({ error: "Could not save your message. Please try again." }, { status: 503 });
      if (imageParts.length) sourceMessageId = savedUserMessage.id;
    }
  } else if (!conversationId) {
    conversationId = `local-${Date.now().toString(36)}`;
  }

  const storedSource = activeArtifact?.payload.source;
  const storedSpatial = storedSource && typeof storedSource === "object" && !Array.isArray(storedSource)
    ? SpatialProgram.safeParse((storedSource as { spatialProgram?: unknown }).spatialProgram) : null;
  const storedPlan = storedSource && typeof storedSource === "object" && !Array.isArray(storedSource)
    ? ConstructionPlan.safeParse((storedSource as { constructionPlan?: unknown }).constructionPlan) : null;

  const recentDraftRows = sb && conversationId ? (await Promise.all([
    listArtifacts(sb, { kind: "document", conversationId, limit: 12 }),
    ...(activeArtifact ? [listArtifacts(sb, { kind: "sheet", conversationId, limit: 4 })] : []),
  ])).flat().sort((a, b) => b.updated_at.localeCompare(a.updated_at)) : [];
  const recentDraft = recentDraftRows.find((row) => row.payload.architecturalDraft && (!activeArtifact || row.updated_at >= activeArtifact.updated_at) &&
    (row.kind !== "sheet" || row.payload.architecturalModelId === activeArtifact?.id));
  const parsedDraft = ArchitecturalDraft.safeParse(recentDraft?.payload.architecturalDraft ?? activeArtifact?.payload.architecturalDraft);
  const activeDraft = parsedDraft.success ? {
    ...parsedDraft.data,
    drawing: imageParts.length ? undefined : parsedDraft.data.drawing,
    plan: parsedDraft.data.plan?.references.length && (!parsedDraft.data.imageReferences?.length || imageParts.length) ? undefined : parsedDraft.data.plan,
    conceptOptions: parsedDraft.data.plan?.references.length && (!parsedDraft.data.imageReferences?.length || imageParts.length) ? undefined : parsedDraft.data.conceptOptions,
  } : undefined;

  const savedDefMap = new Map<string, NonNullable<ConstructionPlan["programs"]>["definitions"][number]>();
  if (sb) {
    const scope = projectId ? { projectId } : { projectId: null };
    const libraryRows = (await Promise.all([
      listArtifacts(sb, { kind: "3d_model", ...scope, limit: 12 }),
      listArtifacts(sb, { kind: "document", ...scope, limit: 12 }),
    ])).flat().sort((a, b) => a.updated_at.localeCompare(b.updated_at));
    for (const row of libraryRows) {
      const payload = row.payload as { source?: { constructionPlan?: { programs?: { definitions?: unknown[] } } }; geometry?: { programs?: { definitions?: unknown[] } } };
      const libraryDraft = ArchitecturalDraft.safeParse(row.payload.architecturalDraft).data;
      const rawDefs = [
        ...(Array.isArray(payload?.geometry?.programs?.definitions) ? payload.geometry.programs.definitions : []),
        ...(Array.isArray(payload?.source?.constructionPlan?.programs?.definitions) ? payload.source.constructionPlan.programs.definitions : []),
        ...(libraryDraft?.plan?.programs?.definitions ?? []),
        ...(libraryDraft?.definitions ?? []),
      ];
      for (const candidate of rawDefs) {
        const valid = Programs.shape.definitions.element.safeParse(candidate);
        if (valid.success) savedDefMap.set(valid.data.key, valid.data);
      }
    }
  }
  const savedDefinitions = [...savedDefMap.values()].slice(0, 24);

  const historyRequest = modelHistoryRequest(req.message);
  const revisionResult = historyRequest && sb ? await reviewModelHistory(historyRequest, activeArtifact, (id) => getArtifact(sb, id)) : undefined;
  const result = revisionResult ?? await runChatOrchestrator({
    message: req.message,
    attachments: req.attachments,
    activeGeometry,
    activeArtifactTitle,
    activeSpatialProgram: storedSpatial?.success ? storedSpatial.data : undefined,
    activeConstructionPlan: storedPlan?.success ? storedPlan.data : undefined,
    activeDraft: activeSourceMonument ? undefined : activeDraft,
    confirmedFacts: projectFacts,
    savedDefinitions,
    toolPreference: req.toolPreference,
    signal: request.signal,
    history: req.history,
    geminiSynthesis: ai.enabled && sb && conversationId ? async ({ message, knowledgeDigest, contextSummary, toolContext }) => {
      const usedTools: ToolCallSummary[] = [];
      const lookups = new Map<string, ReturnType<typeof executeArchitecturalTool>>();
      const observations = new Set<string>();
      const failedMutations = new Map<string, string>();
      let observedState = [toolContext.model, toolContext.plan, toolContext.spatialProgram, toolContext.pendingDefinitions];
      let progress = false, idleRounds = 0;
      const turnTimeout = toolContext.referenceBuild ? Math.min(ai.layoutTimeoutMs, 165_000) : Math.min(ai.timeoutMs, 55_000);
      const loopSignal = AbortSignal.any([request.signal, AbortSignal.timeout(turnTimeout)]);
      toolContext.facts ??= projectFacts;
      toolContext.signal = loopSignal;
      toolContext.renderCache = new WeakMap();
      const seenImages = new Set<string>();
      function freshCaptures(result: ToolCallResult): ToolCallResult {
        if (!result.ok || !result._images?.length) return result;
        const fresh = result._images.filter(({ data }) => {
          if (seenImages.has(data)) return false;
          seenImages.add(data);
          return true;
        });
        return { ...result, _images: fresh };
      }
      let reviewedModel = activeGeometry;
      let visualCheckpoints = 0;
      const explicitReview = /\b(?:critique|review|inspect|assess|improve|refine|fix|polish|check)\b/i.test(message) &&
        /\b(?:exterior|façade|facade|entrance|roof|architecture|composition|visual|interior|stairs?|staircase|circulation|materials?)\b/i.test(message);
      const supportsMultimodalInput = (modelId: string) =>
        /^(?:models\/)?gemini-/i.test(modelId) ||
        (process.env.NODE_ENV === "test" && Boolean(process.env.VITEST || process.env.VITEST_WORKER_ID) && /^(?:gpt-6-luna$|gpt-6\.2-sol$)/i.test(modelId));
      const visualReview = async (explicit = false): Promise<Part[]> => {
        const model = toolContext.model;
        if (!model || activeSourceMonument || visualCheckpoints >= 2 || !supportsMultimodalInput(ai.model)) return [];
        if (!explicit && (model === reviewedModel || (activeGeometry && !explicitReview))) return [];
        const report = inspectToolModel(toolContext, model);
        if (!report.ok || (!explicit && report.spatial?.spaces.some(({ roomId, siteAreaId }) => !roomId && !siteAreaId))) return [];
        reviewedModel = model;
        try {
          const savedView = model.sceneSettings?.preferredView;
          const primary: ReferenceView = isReferenceView(savedView) ? savedView : "perspective";
          let views: ReferenceView[] = [primary, primary === "aerial" ? "human-eye" : "aerial"];
          if (explicitReview) {
            if (/\b(?:stairs?|staircase|circulation|interior)\b/i.test(message)) views = ["sectional-perspective", "interior"];
            else if (/\broof\b/i.test(message)) views = ["aerial", "top"];
            else if (/\b(?:entrance|portal|fa[cç]ade|front|elevation)\b/i.test(message)) views = ["human-eye", "front"];
          }
          const result = freshCaptures(await executeArchitecturalToolAsync("capture_model_viewpoints", { views }, toolContext));
          if (!result.ok) throw new Error(result.error);
          if (!result._images?.length) return [];
          visualCheckpoints++;
          usedTools.push({ name: "visual_review_checkpoint", status: "ok", summary: `Prepared ${result._images.length} canonical model previews` });
          const warning = typeof result.data.samplingNotice === "string" ? ` ${result.data.samplingNotice} Confirm omitted elements using geometry inspection.` : "";
          const coverage = inspectReferenceCoverage(toolContext.compiledPlan ?? toolContext.revisedSavedPlan ?? toolContext.savedPlan, model);
          const coverageParts = coverage ? [{ text: JSON.stringify({ referenceCoverage: coverage, note: "Source indices refer to the original attached images. Counts and attribution are structural checks. Compare the renders against those images for visual agreement." }) }] : [];
          return [...coverageParts, ...result._images.flatMap(({ name, data, mimeType }) => [{ text: `Studio visual checkpoint ${visualCheckpoints}, model revision ${model.revision ?? 0}: ${name}.${warning}` },
            { inlineData: { mimeType, data } }])];
        } catch {
          loopSignal.throwIfAborted();
          usedTools.push({ name: "visual_review_checkpoint", status: "error", summary: "The model was kept. Studio could not render these previews." });
          return [];
        }
      };
      const history = req.history.filter((item) => item.role !== "system").slice(-6).map(({ role, content }) => ({ role, content: content.slice(0, 1000) }));
      try {
        const savedId = toolContext.drawing?.sourceMessageId;
        if (savedId && user && !imageParts.length) {
          const { data } = await sb.from("chat_messages").select("attachments").eq("id", savedId)
            .eq("conversation_id", conversationId).eq("user_id", user.id).eq("role", "user").maybeSingle();
          const images = ChatAttachment.array().max(4).safeParse(data?.attachments);
          if (!images.success || images.data.length !== toolContext.sourceCount || images.data.some((image, i) =>
            image.id !== activeDraft?.imageReferences?.[i]?.id || Boolean(addImage(image))))
            throw new AiError("invalid_output", "The saved drawing attachments could not be verified. The last accepted draft was preserved.");
        }
        const generated = await claudeGenerateWithTools({
          system: toolContext.referenceBuild ? REFERENCE_BUILD_SYSTEM : CHAT_AGENT_SYSTEM,
          initialContent: [{ type: "text", text: JSON.stringify({ history, message, activeModel: activeSourceMonument ? "A saved source monument is active. Its geometry cannot be edited by these tools." : contextSummary,
            referenceKnowledge: toolContext.referenceBuild ? undefined : knowledgeDigest,
            drawing: toolContext.drawing && toolContext.plan ? { ...stageSummary(toolContext.drawing, toolContext.plan),
              readings: toolContext.drawing.readings, plates: toolContext.plan.levels.map(l => l.perimeter.map(e => e.at)) } : undefined,
            confirmedProjectFacts: (toolContext.facts ?? projectFacts).map(({ key, label, value, unit }) => ({ key, label, value, unit })),
          }) }],
          declarationsForTurn: () => chatToolDeclarations(toolContext, !activeSourceMonument), maxTurns: 8, maxTokens: 8192,
          recoverStage: (reason) => {
            if (!toolContext.referenceBuild || toolContext.model || (toolContext.plan && !toolContext.drawing)) return;
            if (reason === "missing_call" && !toolContext.drawing) return;
            toolContext.stagedReference = true;
            const next = toolContext.drawing && toolContext.plan ? stageSummary(toolContext.drawing, toolContext.plan) : { nextTool: "start_reference_drawing" };
            return "No calls from the last response were applied. Regenerate only the next batch. Use one plate or a smaller batch and more=true where available. " + JSON.stringify(next);
          },
          checkpoint: () => {
            if (toolContext.conceptPreviews?.length) return "complete";
            idleRounds = progress ? 0 : idleRounds + 1;
            progress = false;
            if (idleRounds >= 4) return "stalled";
          },
          reviewParts: async () => {
            const parts = await visualReview();
            return parts
              .filter((p): p is { text: string } => "text" in p && typeof p.text === "string")
              .map((p) => ({ type: "text" as const, text: p.text }));
          },
          signal: loopSignal,
          runProviderCall: (turn, send) => budgetClaudeCall(
            sb,
            { modelId: DEFAULT_CLAUDE_CONFIG.modelId },
            conversationId,
            send,
            `${conversationId}\n${turn}\n${req.message}\n${req.attachments.map((a) => `${a.name}:${a.sizeBytes ?? 0}`).join(",")}`,
          ),
          onToolCall: async (name, args) => {
            const state = [toolContext.model, toolContext.plan, toolContext.spatialProgram, toolContext.pendingDefinitions];
            if (state.some((value, index) => value !== observedState[index])) {
              observedState = state;
              observations.clear();
              failedMutations.clear();
              lookups.clear();
            }
            const isPlacement = name === "place_taj_dome_shell" || name === "place_taj_dome_assembly" || name === "place_taj_minaret_assembly" || name === "place_rakuraku_handrail" || name === "place_rakuraku_window" || name === "place_rakuraku_folded_roof" || name === "place_rakuraku_parapet";
            const initialBuild = name === "execute_construction_program" || name === "build_reference_model" || name === "repair_reference_flight" ||
              name === "start_reference_drawing" || name.startsWith("append_reference_");
            const isMutation = initialBuild || name === "apply_targeted_correction" || name === "configure_render_settings" || isPlacement;
            const blockedMonument = activeSourceMonument && isMutation;
            const blockedReplace = Boolean(activeGeometry ?? toolContext.model) && initialBuild;
            const safeArgs = name === "apply_targeted_correction" && Array.isArray(args.operations)
              ? {
                  ...args,
                  operations: args.operations.map((op) =>
                    op && typeof op === "object" ? { ...(op as Record<string, unknown>), acknowledge: undefined } : op,
                  ),
                }
              : args;
            const available = chatToolDeclarations(toolContext, !activeSourceMonument).some((tool) => tool.name === name);
            const cacheKey = ["discover_architectural_capabilities", "list_available_components", "retrieve_architectural_knowledge", "retrieve_precedents"].includes(name)
              ? `${name}:${toolContext.model ? "model" : toolContext.plan ? "plan" : "brief"}:${canonicalJson(safeArgs)}` : undefined;
            const changesPlan = /^(?:stage_construction_|create_(?:architectural_program|spatial_program|reusable_assembly)$)/.test(name);
            const failureKey = isMutation || changesPlan || name === "apply_architectural_operation"
              ? `${name}:${canonicalJson(safeArgs)}` : undefined;
            const priorFailure = failureKey && available ? failedMutations.get(failureKey) : undefined;
            // Discovery sets routing state, so repeat it locally when requested or after custom assembly staging.
            const cached = cacheKey && name !== "discover_architectural_capabilities" && name !== "list_available_components" ? lookups.get(cacheKey) : undefined;
            const recordOutcome = (outcome: ReturnType<typeof executeArchitecturalTool>) => {
              if (failureKey && available && !blockedMonument && !blockedReplace && !outcome.ok && !priorFailure) {
                // A failed reference compile stages a new plan object. Remember this rejection
                // against that plan, without carrying earlier flight failures into it.
                if (toolContext.referenceBuild && toolContext.plan !== observedState[1]) {
                  observedState[1] = toolContext.plan;
                  failedMutations.clear();
                  observations.clear();
                  lookups.clear();
                }
                failedMutations.set(failureKey, outcome.error);
              }
              const repeated = cacheKey ? lookups.has(cacheKey) : false;
              if (cacheKey) lookups.set(cacheKey, outcome);
              const readOnly = /^(?:inspect_|validate_geometry$|capture_model_viewpoints$)/.test(name);
              const observation = readOnly ? `${name}:${toolContext.model?.revision ?? 0}:${canonicalJson(safeArgs)}` : undefined;
              const alreadyObserved = observation ? observations.has(observation) : false;
              if (observation && outcome.ok) observations.add(observation);
              if (outcome.ok && !outcome.data.unchanged && !repeated && !alreadyObserved && (!cacheKey || lookups.size <= 4)) progress = true;
              usedTools.push({ name, status: outcome.ok ? "ok" : "error", summary: outcome.ok ? repeated || alreadyObserved ? "reused" : "completed" : outcome.error });
              return outcome;
            };
            if (!priorFailure && !cached && !blockedMonument && !blockedReplace && available && name === "capture_model_viewpoints") {
              return executeArchitecturalToolAsync(name, safeArgs, toolContext).then((result) => {
                if (result.ok && result._images?.length) reviewedModel = toolContext.model;
                return freshCaptures(recordOutcome(result));
              });
            }
            const outcome = priorFailure
              ? { ok: false as const, error: `Repeated identical rejected call (${priorFailure}). Change the failing fields or choose another operation.` }
              : cached ?? (blockedMonument
                ? { ok: false as const, error: "Source monument models cannot be modified through these tools." }
                : blockedReplace
                  ? { ok: false as const, error: "An active model already exists in this conversation. Use apply_targeted_correction or component placement to modify it incrementally." }
                  : available ? executeArchitecturalTool(name, safeArgs, toolContext)
                    : { ok: false as const, error: "This tool is unavailable at the current stage. Use a declared tool or complete its prerequisite. Existing work was preserved." });
            return recordOutcome(outcome);
          },
        });
        const interruption = generated.stop === "response" ? undefined : new AiError("invalid_output",
          generated.stop === "no_progress" ? "Stopped after repeated tool rounds without progress. Resume the saved stage with one specific operation."
          : generated.stop === "turn_limit" ? "The AI reached the tool-turn limit." : "The AI reached the output limit. Resume the saved stage with one smaller operation.");
        return { replyText: generated.summary || "The model needs further development.", usedTools, interruption };
      } catch (error) {
        if (!(error instanceof AiError)) throw error;
        return { replyText: error.message, usedTools, interruption: error };
      }
    } : undefined,
  });

  let blocks = result.blocks;
  if (sourceMessageId && result.createdDraft?.drawing) result.createdDraft.drawing.sourceMessageId = sourceMessageId;

  if (sb && conversationId) {
    let artifact: ArtifactWrite | undefined;
    if (result.createdMonument) {
      artifact = {
        kind: "3d_model",
        title: result.createdMonument.name, summary: "Pinned Monuments of India source builder",
        payload: { sourceMonument: result.createdMonument },
      };
    } else if (result.createdGeometry) {
      const previousSource = activeArtifact?.payload.source;
      const previousOperations = (previousSource as { subsequentOperations?: unknown } | undefined)?.subsequentOperations;
      const inheritedSource = previousSource && typeof previousSource === "object" && !Array.isArray(previousSource)
        && result.createdOperations && (result.revisedConstructionSource || Array.isArray(previousOperations))
        ? { ...previousSource, subsequentOperations: [...(Array.isArray(previousOperations) ? previousOperations : []), ...result.createdOperations],
          ...(result.revisedConstructionSource ? { constructionPlan: result.revisedConstructionSource } : {}),
          ...(result.createdInspection ? { inspection: result.createdInspection } : {}) }
        : undefined;
      const source = revisionResult?.restored?.payload.source ?? result.createdSource ?? inheritedSource;
      artifact = {
        kind: "3d_model",
        parentId: activeArtifact?.id,
        title: result.createdTitle ?? "Studio 3D Concept",
        summary: `${result.architecturalStatus === "incomplete_draft" ? "Incomplete draft · " : ""}${result.createdGeometry.walls.length} walls · ${result.createdGeometry.forms?.length ?? 0} parametric forms`,
        payload: { geometry: result.createdGeometry, ...(source ? { source } : {}), ...(result.createdDraft ? { architecturalDraft: result.createdDraft } : {}),
          ...(revisionResult?.restored ? { restoredFrom: revisionResult.restored.id, architecturalStatus: revisionResult.restored.payload.architecturalStatus ?? "incomplete_draft" } : {}),
          ...(result.architecturalStatus ? { architecturalStatus: result.architecturalStatus } : {}) },
        thumbnailUrl: result.thumbnailUrl ?? null,
      };
    } else {
      const primary = blocks.find((b) => b.type === "palette" || b.type === "material_board" || b.type === "artifact_sheet");
      if (primary) {
        const kind =
          primary.type === "artifact_sheet" ? "sheet" : primary.type === "material_board" ? "material_board" : "palette";
        artifact = {
          kind,
          ...(kind === "sheet" && activeArtifact ? { parentId: activeArtifact.id } : {}),
          title: primary.title,
          summary: "Saved from conversation",
          payload: { ...primary, ...(result.createdDraft && primary.type === "artifact_sheet" && activeArtifact
            ? { architecturalDraft: result.createdDraft, architecturalModelId: activeArtifact.id } : {}) },
        };
      } else if (result.createdDraft) {
        artifact = { kind: "document", title: "Architectural draft", summary: "Staged architectural requirements and reusable definitions",
          payload: { architecturalDraft: result.createdDraft } };
      }
    }

    const savedArtifactId = artifact ? randomUUID() : null;
    if (savedArtifactId && artifact?.kind === "3d_model") {
      blocks = blocks.map((block) => (block.type === "artifact_3d" && !block.previewOnly) || block.type === "artifact_monument"
        ? { ...block, artifactId: savedArtifactId } : block);
    }
    const reply = {
      conversationId,
      content: result.replyText,
      blocks,
      toolCalls: result.toolCalls,
      errorCode: result.errorCode ?? null,
    };
    const savedMsg = artifact && savedArtifactId
      ? await saveChatArtifactReply(sb, { ...reply, artifact: { ...artifact, id: savedArtifactId } })
      : await appendChatMessage(sb, { ...reply, role: "assistant" });
    if (!savedMsg) {
      const error = artifact
        ? "Your message was saved, but the reply and its creation could not be saved. Please retry."
        : "Your message was saved, but the reply could not be saved. Please retry.";
      return NextResponse.json({ error }, { status: 503 });
    }

    const responseBody: ChatTurnResponse = {
      conversationId,
      conversationTitle,
      assistantMessage: {
        id: savedMsg.id,
        role: "assistant",
        content: result.replyText,
        attachments: [],
        blocks,
        toolCalls: result.toolCalls,
        errorCode: result.errorCode ?? null,
        createdAt: savedMsg.created_at,
      },
      savedArtifactId,
    };
    return NextResponse.json(responseBody);
  }

  const responseBody: ChatTurnResponse = {
    conversationId,
    conversationTitle,
    assistantMessage: {
      id: `msg-${Date.now().toString(36)}`,
      role: "assistant",
      content: result.replyText,
      attachments: [],
      blocks,
      toolCalls: result.toolCalls,
      errorCode: result.errorCode ?? null,
      createdAt: new Date().toISOString(),
    },
    savedArtifactId: null,
  };
  return NextResponse.json(responseBody);
}
