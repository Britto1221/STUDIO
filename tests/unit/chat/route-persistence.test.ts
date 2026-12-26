import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  create: vi.fn(), append: vi.fn(), orchestrate: vi.fn(), config: vi.fn(),
  generate: vi.fn(), budget: vi.fn(), execute: vi.fn(), save: vi.fn(), get: vi.fn(), list: vi.fn(),
  conversation: vi.fn(), facts: vi.fn(),
}));
vi.mock("@/lib/env", () => ({ isSupabaseConfigured: () => true, aiConfig: mocks.config }));
vi.mock("@/lib/supabase/server", () => ({ currentUser: async () => ({ id: "user" }), supabaseServer: async () => ({}) }));
vi.mock("@/lib/gemini/provider", () => ({ generateWithTools: mocks.generate }));
vi.mock("@/lib/gemini/chat-budget", () => ({ budgetChatCall: mocks.budget, budgetClaudeCall: mocks.budget }));
vi.mock(import("@/lib/vision/tools"), async (original) => ({ ...(await original()), executeArchitecturalTool: mocks.execute }));
vi.mock("@/features/projects/specs", () => ({ loadConfirmedDesignFacts: mocks.facts }));
vi.mock("@/features/chat/store", () => ({
  createConversation: mocks.create, appendChatMessage: mocks.append,
  getConversation: mocks.conversation, getArtifact: mocks.get, listArtifacts: mocks.list, saveChatArtifactReply: mocks.save,
}));
vi.mock("@/lib/chat/orchestrator", () => ({ runChatOrchestrator: mocks.orchestrate }));

import { POST } from "@/app/api/chat/route";
import { compileConstruction } from "@/lib/vision/construction";
import { benchmarks } from "../../fixtures/architecture/benchmarks";

const request = () => new Request("http://localhost/api/chat", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ message: "Hello Studio" }),
});

describe("chat persistence failures", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.create.mockResolvedValue({ id: "conversation", title: "Hello Studio" });
    mocks.conversation.mockResolvedValue({ id: "conversation", title: "Hello Studio", project_id: null });
    mocks.facts.mockResolvedValue([]);
    mocks.append.mockResolvedValue({ id: "message", created_at: "2026-12-06T00:00:00Z" });
    mocks.orchestrate.mockResolvedValue({ replyText: "Hello", blocks: [], toolCalls: [] });
    mocks.save.mockResolvedValue({ id: "artifact-reply", created_at: "2026-12-06T00:00:00Z" });
    mocks.list.mockResolvedValue([]);
    mocks.config.mockReturnValue({ enabled: false });
  });

  it("does not generate a reply if the conversation or user message cannot be saved", async () => {
    mocks.create.mockResolvedValueOnce(null);
    expect((await POST(request())).status).toBe(503);
    expect(mocks.orchestrate).not.toHaveBeenCalled();
    mocks.append.mockResolvedValueOnce(null);
    expect((await POST(request())).status).toBe(503);
    expect(mocks.orchestrate).not.toHaveBeenCalled();
  });

  it("reports a failed assistant save rather than returning an unsaved message as success", async () => {
    mocks.append.mockResolvedValueOnce({ id: "user-message" }).mockResolvedValueOnce(null);
    const response = await POST(request());
    expect(response.status).toBe(503);
    expect((await response.json()).error).toContain("reply could not be saved");
  });

  it("saves a generated model together with its actual source program", async () => {
    const geometry = compileConstruction(benchmarks[0].plan, benchmarks[0].sources).geometry;
    const source = { constructionPlan: benchmarks[0].plan, subsequentOperations: [], referenceDigest: "Reference context", imageReferences: [] };
    mocks.orchestrate.mockResolvedValue({ replyText: "Created", blocks: [], toolCalls: [], createdGeometry: geometry, createdSource: source });
    expect((await POST(request())).status).toBe(200);
    expect(mocks.save.mock.calls[0][1].artifact.payload).toEqual({ geometry, source });
  });

  it("persists a source monument descriptor and returns its saved artifact id", async () => {
    const source = { id: "red-fort", name: "Red Fort", revision: "367d134e375ae20100b2e9b9c0726a014dfe02b4" };
    mocks.orchestrate.mockResolvedValue({ replyText: "Open it", toolCalls: [], createdMonument: source,
      blocks: [{ type: "artifact_monument", id: "card", title: "Red Fort", monumentId: "red-fort", revision: source.revision }] });
    const response = await POST(request());
    expect(response.status).toBe(200);
    const saved = mocks.save.mock.calls[0][1];
    expect(saved.artifact.payload).toEqual({ sourceMonument: source });
    expect(saved.blocks[0].artifactId).toBe(saved.artifact.id);
    expect((await response.json()).assistantMessage.blocks[0].artifactId).toBe(saved.artifact.id);
  });

  it("blocks provider edits when the active artifact is a source monument", async () => {
    mocks.get.mockResolvedValue({ id: "source", kind: "3d_model", conversation_id: "conversation", payload: { sourceMonument: { id: "red-fort" } } });
    mocks.config.mockReturnValue({ enabled: true, apiKey: "test-only", model: "test-model", timeoutMs: 10000 });
    mocks.generate.mockImplementation(async (input) => {
      expect(input.onToolCall("execute_construction_program", {})).toMatchObject({ ok: false });
      expect(input.onToolCall("place_taj_dome_shell", {})).toMatchObject({ ok: false });
      expect(input.onToolCall("place_taj_dome_assembly", {})).toMatchObject({ ok: false });
      expect(input.onToolCall("place_taj_minaret_assembly", {})).toMatchObject({ ok: false });
      expect(input.onToolCall("place_rakuraku_handrail", {})).toMatchObject({ ok: false });
      expect(input.onToolCall("place_rakuraku_window", {})).toMatchObject({ ok: false });
      expect(input.onToolCall("place_rakuraku_folded_roof", {})).toMatchObject({ ok: false });
      expect(input.onToolCall("place_rakuraku_parapet", {})).toMatchObject({ ok: false });
      return { summary: "Use the editor." };
    });
    mocks.orchestrate.mockImplementation(async (input) => {
      const result = await input.geminiSynthesis({ message: "Edit", knowledgeDigest: "", contextSummary: "", toolContext: { sourceCount: 0 } });
      return { replyText: result.replyText, blocks: [], toolCalls: result.usedTools };
    });
    const req = new Request("http://localhost/api/chat", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Edit", conversationId: "conversation", activeArtifactId: "source" }) });
    expect((await POST(req)).status).toBe(200);
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it("reports a creation-save failure rather than claiming the model was saved", async () => {
    const geometry = compileConstruction(benchmarks[0].plan, benchmarks[0].sources).geometry;
    mocks.orchestrate.mockResolvedValue({ replyText: "Created", blocks: [], toolCalls: [], createdGeometry: geometry });
    mocks.save.mockResolvedValueOnce(null);
    const response = await POST(request());
    expect(response.status).toBe(503);
    expect((await response.json()).error).toContain("reply and its creation could not be saved");
    expect(mocks.append).toHaveBeenCalledTimes(1);
    expect(mocks.append.mock.calls[0][1].role).toBe("user");
  });

  it("creates an edit revision from the saved model and preserves its source lineage", async () => {
    const geometry = compileConstruction(benchmarks[0].plan, benchmarks[0].sources).geometry!;
    const source = { constructionPlan: benchmarks[0].plan, subsequentOperations: [], referenceDigest: "Context", imageReferences: [] };
    mocks.get.mockResolvedValue({ id: "parent", kind: "3d_model", conversation_id: "conversation", title: "House", version: 2, payload: { geometry, source } });
    const operation = { kind: "set_surface_material", surface: "walls", material: "stone" };
    mocks.orchestrate.mockResolvedValue({ replyText: "Updated", blocks: [], toolCalls: [], createdGeometry: geometry, createdOperations: [operation] });
    const req = new Request("http://localhost/api/chat", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Change the walls", conversationId: "conversation", activeArtifactId: "parent", activeGeometry: { ...geometry, materials: { ...geometry.materials, walls: "#ffffff" } } }),
    });
    expect((await POST(req)).status).toBe(200);
    expect(mocks.orchestrate.mock.calls[0][0].activeGeometry.materials.walls).toBe(geometry.materials.walls);
    expect(mocks.orchestrate.mock.calls[0][0].activeConstructionPlan).toEqual(source.constructionPlan);
    expect(mocks.save.mock.calls[0][1].artifact).toMatchObject({ parentId: "parent", payload: { source: { constructionPlan: source.constructionPlan, subsequentOperations: [operation] } } });
  });

  it("refuses to use a model from a different conversation", async () => {
    mocks.get.mockResolvedValue({ id: "parent", kind: "3d_model", conversation_id: "other", payload: {} });
    const req = new Request("http://localhost/api/chat", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Edit", conversationId: "conversation", activeArtifactId: "parent" }),
    });
    expect((await POST(req)).status).toBe(404);
    expect(mocks.orchestrate).not.toHaveBeenCalled();
    expect(mocks.append).not.toHaveBeenCalled();
  });

  it("does not expose a malformed saved construction program to chat tools", async () => {
    const geometry = compileConstruction(benchmarks[0].plan, benchmarks[0].sources).geometry!;
    mocks.get.mockResolvedValue({ id: "parent", kind: "3d_model", conversation_id: "conversation", payload: { geometry, source: { constructionPlan: { title: "invalid" } } } });
    const req = new Request("http://localhost/api/chat", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Inspect", conversationId: "conversation", activeArtifactId: "parent" }) });
    expect((await POST(req)).status).toBe(200);
    expect(mocks.orchestrate.mock.calls[0][0].activeConstructionPlan).toBeUndefined();
  });

  it("uses the latest saved model when a client omits its artifact id", async () => {
    const geometry = compileConstruction(benchmarks[0].plan, benchmarks[0].sources).geometry!;
    mocks.list.mockResolvedValueOnce([{ id: "latest", kind: "3d_model", conversation_id: "conversation", title: "House", version: 2, payload: { geometry } }]);
    const req = new Request("http://localhost/api/chat", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Inspect", conversationId: "conversation", activeGeometry: { ...geometry, materials: { ...geometry.materials, walls: "#ffffff" } } }),
    });
    expect((await POST(req)).status).toBe(200);
    expect(mocks.orchestrate.mock.calls[0][0].activeGeometry.materials.walls).toBe(geometry.materials.walls);
  });

  it("rejects cross-origin and oversized chat requests before processing", async () => {
    const crossOrigin = new Request("http://localhost/api/chat", {
      method: "POST", headers: { "Content-Type": "application/json", Origin: "http://other.test" }, body: "{}",
    });
    expect((await POST(crossOrigin)).status).toBe(403);
    const oversized = new Request("http://localhost/api/chat", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "x".repeat(4_400_001),
    });
    expect((await POST(oversized)).status).toBe(413);
    expect(mocks.orchestrate).not.toHaveBeenCalled();
  });

  it("accepts a same-origin request when the server URL uses an internal hostname", async () => {
    const proxied = new Request("http://localhost:48330/api/chat", {
      method: "POST", headers: { "Content-Type": "application/json", Origin: "http://127.0.0.1:48330", Host: "127.0.0.1:48330" },
      body: JSON.stringify({ message: "Hello Studio" }),
    });
    expect((await POST(proxied)).status).toBe(200);
  });

  it("routes an AI provider turn through the conversation budget", async () => {
    mocks.config.mockReturnValue({ enabled: true, apiKey: "test-only", model: "test-model", dailyLimit: 4, sessionLimit: 2, timeoutMs: 10000 });
    mocks.budget.mockImplementation(async (_sb, _config, _id, send) => send());
    mocks.generate.mockImplementation(async (input) => {
      await input.runProviderCall(0, async () => ({ usageMetadata: {} }));
      return { summary: "Ready" };
    });
    mocks.orchestrate.mockImplementation(async (input) => {
      const result = await input.geminiSynthesis({ message: "Hello", knowledgeDigest: "", contextSummary: "", toolContext: { sourceCount: 0 } });
      return { replyText: result.replyText, blocks: [], toolCalls: result.usedTools };
    });
    expect((await POST(request())).status).toBe(200);
    expect(mocks.budget).toHaveBeenCalledOnce();
    expect(mocks.budget.mock.calls[0][2]).toBe("conversation");
  });

  it("blocks full model replacement on active models while allowing targeted modifications with stripped acknowledge", async () => {
    const model = compileConstruction(benchmarks[0].plan, benchmarks[0].sources).geometry;
    expect(model).toBeTruthy();
    mocks.config.mockReturnValue({ enabled: true, apiKey: "test-only", model: "test-model", dailyLimit: 4, sessionLimit: 2, timeoutMs: 10000 });
    mocks.execute.mockImplementation((name, _args, context) => {
      if (name === "list_available_components") context.requestedSourceTools = ["place_rakuraku_handrail"];
      return { ok: true, data: { applied: [] } };
    });
    mocks.generate.mockImplementation(async (input) => {
      expect(input.onToolCall("execute_construction_program", {})).toMatchObject({ ok: false });
      input.onToolCall("apply_targeted_correction", { operations: [{ kind: "set_surface_material", surface: "roof", material: "copper", acknowledge: true }] });
      expect(input.onToolCall("place_rakuraku_handrail", { id: "rail" })).toMatchObject({ ok: false });
      input.onToolCall("list_available_components", { category: "circulation" });
      expect(input.onToolCall("place_rakuraku_handrail", { id: "rail" })).toMatchObject({ ok: true });
      return { summary: "Updated model." };
    });
    mocks.orchestrate.mockImplementation(async (input) => {
      const result = await input.geminiSynthesis({ message: "Edit", knowledgeDigest: "", contextSummary: "", toolContext: { sourceCount: 0, model } });
      return { replyText: result.replyText, blocks: [], toolCalls: result.usedTools };
    });
    const req = new Request("http://localhost/api/chat", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Edit", activeGeometry: model }),
    });
    expect((await POST(req)).status).toBe(200);
    expect(mocks.execute).toHaveBeenCalledTimes(3);
    expect(mocks.execute.mock.calls[0][0]).toBe("apply_targeted_correction");
    expect(mocks.execute.mock.calls[0][1]).toMatchObject({ operations: [{ kind: "set_surface_material", acknowledge: undefined }] });
    expect(mocks.execute.mock.calls[1][0]).toBe("list_available_components");
    expect(mocks.execute.mock.calls[2][0]).toBe("place_rakuraku_handrail");
  });

  it("forwards validated image bytes to the budgeted model request and rejects mismatched files", async () => {
    const attachment = { id: "img", name: "plan.png", kind: "image", mime: "image/png", dataUrl: "data:image/png;base64,iVBORw0KGgo=" };
    mocks.config.mockReturnValue({ enabled: true, apiKey: "test-only", model: "test-model", dailyLimit: 4, sessionLimit: 2, timeoutMs: 10000 });
    mocks.generate.mockImplementation(async (input) => {
      expect(input.parts).toContainEqual({ inlineData: { mimeType: "image/png", data: "iVBORw0KGgo=" } });
      return { summary: "Reviewed." };
    });
    mocks.orchestrate.mockImplementation(async (input) => {
      const result = await input.geminiSynthesis({ message: "Inspect", knowledgeDigest: "", contextSummary: "", toolContext: { sourceCount: 1 } });
      return { replyText: result.replyText, blocks: [], toolCalls: result.usedTools };
    });
    const imageRequest = (dataUrl: string) => new Request("http://localhost/api/chat", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Inspect", attachments: [{ ...attachment, dataUrl }] }),
    });
    expect((await POST(imageRequest(attachment.dataUrl))).status).toBe(200);
    expect((await POST(imageRequest("data:image/png;base64,SGVsbG8="))).status).toBe(400);
    expect(mocks.orchestrate).toHaveBeenCalledOnce();
  });

  it("loads validated reusable assembly definitions from prior saved 3d_model artifacts", async () => {
    const savedDef = {
      key: "louver01", label: "Louver Module", role: "envelope",
      forms: [{ key: "fin", form: { kind: "extrude", role: "screen", label: "Fin", outline: [[0, 0], [0.2, 0], [0.2, 0.5], [0, 0.5]], height: 2 } }],
    };
    mocks.list.mockImplementation(async (_client, filters) => filters.kind === "3d_model" && filters.projectId === null ? [{
      id: "prior-model", kind: "3d_model", conversation_id: "other-conv", updated_at: "2026-12-06T00:00:00Z",
      payload: { geometry: { programs: { definitions: [savedDef, { key: "bad" }], instances: [] } } },
    }] : []);
    await POST(request());
    expect(mocks.orchestrate.mock.calls[0][0].savedDefinitions).toEqual([savedDef]);
  });

  it("loads the saved project's confirmed facts and scoped reusable assemblies when chat is reopened", async () => {
    const projectId = "11111111-1111-4111-8111-111111111111";
    const fact = { key: "building.floor_count", label: "Storey count", category: "Building", value: "2", unit: null, provenance: "confirmed", source: "Project owner" };
    mocks.conversation.mockResolvedValue({ id: "conversation", title: "Saved studio", project_id: projectId });
    mocks.facts.mockResolvedValue([fact]);
    mocks.config.mockReturnValue({ enabled: true, apiKey: "test-only", model: "test-model", dailyLimit: 4, sessionLimit: 2, timeoutMs: 10000 });
    mocks.budget.mockImplementation(async (_sb, _config, _id, send) => send());
    mocks.generate.mockImplementation(async (input) => {
      expect(JSON.parse(input.parts[0].text).confirmedProjectFacts).toEqual([{ key: fact.key, label: fact.label, value: fact.value, unit: null }]);
      await input.runProviderCall(0, async () => ({ usageMetadata: {} }));
      return { summary: "Done" };
    });
    mocks.orchestrate.mockImplementation(async (input) => {
      const toolContext = { sourceCount: 0 };
      const result = await input.geminiSynthesis({ message: "Build", knowledgeDigest: "", contextSummary: "", toolContext });
      expect(toolContext).toMatchObject({ facts: [fact] });
      return { replyText: result.replyText, blocks: [], toolCalls: result.usedTools };
    });
    const req = new Request("http://localhost/api/chat", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Build", conversationId: "conversation" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect((await res.json()).conversationTitle).toBe("Saved studio");
    expect(mocks.facts).toHaveBeenCalledWith(expect.anything(), projectId, "user");
    expect(mocks.list).toHaveBeenCalledWith(expect.anything(), { kind: "3d_model", projectId, limit: 12 });
    expect(typeof mocks.budget.mock.calls[0][4]).toBe("string");
  });

  it("saves a standalone assembly draft atomically and makes it discoverable in a new chat in the same project", async () => {
    const projectId = "11111111-1111-4111-8111-111111111111";
    const definition = { key: "frame", label: "Weather frame", forms: [{ key: "leg", form: {
      label: "End plate", kind: "extrude", role: "screen", height: 2, outline: [[0, 0], [0.5, 0], [0.5, 0.2], [0, 0.2]],
    } }] };
    const requestInProject = () => new Request("http://localhost/api/chat", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: "Work on the shelter", projectId }),
    });
    mocks.orchestrate.mockResolvedValueOnce({ replyText: "Staged frame", blocks: [], toolCalls: [], createdDraft: { definitions: [definition] } });
    expect((await POST(requestInProject())).status).toBe(200);
    expect(mocks.save.mock.calls[0][1].artifact).toMatchObject({ kind: "document", payload: { architecturalDraft: { definitions: [definition] } } });

    mocks.list.mockImplementation(async (_client, filters) => filters.kind === "document" && filters.projectId === projectId ? [{
      kind: "document", updated_at: "2026-12-06T00:00:00Z", payload: { architecturalDraft: { definitions: [definition] } },
    }] : []);
    expect((await POST(requestInProject())).status).toBe(200);
    expect(mocks.orchestrate.mock.calls.at(-1)?.[0].savedDefinitions).toEqual([definition]);
    expect(mocks.list).toHaveBeenCalledWith(expect.anything(), { kind: "document", projectId, limit: 12 });
  });

  it("rejects a project switch on an existing conversation before reading its facts or writing messages", async () => {
    const req = new Request("http://localhost/api/chat", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Build", conversationId: "conversation", projectId: "11111111-1111-4111-8111-111111111111" }),
    });
    expect((await POST(req)).status).toBe(409);
    expect(mocks.facts).not.toHaveBeenCalled();
    expect(mocks.append).not.toHaveBeenCalled();
  });
});
