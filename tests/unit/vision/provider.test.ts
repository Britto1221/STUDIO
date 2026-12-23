import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { generateJson, generateWithTools } from "@/lib/gemini/provider";
import { AiError } from "@/lib/gemini/policy";
import { ARCHITECTURAL_TOOL_DECLARATIONS, executeArchitecturalTool, type ArchitecturalToolContext } from "@/lib/vision/tools";
import { benchmarks } from "../../fixtures/architecture/benchmarks";

const schema = z.object({ summary: z.string().max(150) });
const input = {
  apiKey: "studio-k-test-only", model: "gemini-3.5-flash-lite", system: "Describe the studio drawing.",
  parts: [{ text: "Drawing instructions" }, { inlineData: { mimeType: "image/png", data: "AAAA" } }],
  schema, maxOutputTokens: 200, signal: new AbortController().signal,
};

afterEach(() => vi.unstubAllGlobals());

describe("Gemini SDK adapter", () => {
  it("discards even parseable calls on MAX_TOKENS and never applies a repeated operation id", async () => {
    const call = { functionCall: { id:"one", name:"stage", args:{label:"Façade"} } };
    const response = (finishReason:string, parts:object[])=>Response.json({candidates:[{finishReason,content:{role:"model",parts}}]});
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(response("MAX_TOKENS",[call]))
      .mockResolvedValueOnce(response("STOP",[call,call]))
      .mockResolvedValueOnce(response("STOP",[{text:"Étage"}]));
    vi.stubGlobal("fetch",fetch);
    const onToolCall=vi.fn(()=>({ok:true}));
    const result=await generateWithTools({...input,declarations:[],onToolCall,runProviderCall:(_turn,send)=>send(),
      recoverStage:reason=>reason==="truncated"?"Resume the batch":undefined});
    expect(onToolCall).toHaveBeenCalledTimes(1);
    expect(onToolCall).toHaveBeenCalledWith("stage",{label:"Façade"});
    expect(result.summary).toBe("Étage");
    expect(String(fetch.mock.calls[1][1]?.body)).not.toContain("Façade");
    expect(String(fetch.mock.calls[2][1]?.body)).toContain("Duplicate operation ID");
  });
  it("returns real compile and correction inspection feedback to the next accounted provider turn", async () => {
    const plan = benchmarks[0].plan;
    const reply = (...parts: object[]) => Response.json({
      candidates: [{ content: { role: "model", parts }, finishReason: "STOP" }],
    });
    const tool = (name: string, args: object) => ({ functionCall: { name, args } });
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(reply(tool("create_architectural_program", { plan }), tool("execute_construction_program", {})))
      .mockResolvedValueOnce(reply(tool("apply_targeted_correction", {
        operations: [{ kind: "set_surface_material", surface: "roof", material: "copper" }],
      })))
      .mockResolvedValueOnce(reply({ text: "Review complete." }));
    vi.stubGlobal("fetch", fetch);
    const context: ArchitecturalToolContext = { sourceCount: benchmarks[0].sources };
    const accounted: number[] = [];
    const result = await generateWithTools({
      ...input, declarations: ARCHITECTURAL_TOOL_DECLARATIONS, maxTurns: 3,
      onToolCall: (name, args) => executeArchitecturalTool(name, args, context),
      runProviderCall: (turn, send) => { accounted.push(turn); return send(); },
    });
    const compileResponse = JSON.parse(String(fetch.mock.calls[1][1]?.body)).contents.at(-1).parts[1].functionResponse.response;
    const revisionResponse = JSON.parse(String(fetch.mock.calls[2][1]?.body)).contents.at(-1).parts[0].functionResponse.response;
    expect(compileResponse).toMatchObject({ ok: true, data: { findings: expect.any(Array), counts: expect.any(Object) } });
    expect(revisionResponse).toMatchObject({ ok: true, data: { beforeCounts: compileResponse.data.counts, findings: expect.any(Array) } });
    expect(context.editsSinceCompilation).toMatchObject([{ kind: "set_surface_material", surface: "roof", material: "copper" }]);
    expect(accounted).toEqual([0, 1, 2]);
    expect(result.summary).toBe("Review complete.");
  });

  it("forwards tool-produced inline images to the next Gemini turn without bloating functionResponse", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(Response.json({
        candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "capture_model_viewpoints", args: {} } }] }, finishReason: "STOP" }],
      }))
      .mockResolvedValueOnce(Response.json({
        candidates: [{ content: { role: "model", parts: [{ text: "Inspected rendered perspective." }] }, finishReason: "STOP" }],
      }));
    vi.stubGlobal("fetch", fetch);
    const result = await generateWithTools({
      ...input, declarations: ARCHITECTURAL_TOOL_DECLARATIONS,
      onToolCall: () => ({ ok: true, data: { views: ["perspective"] }, _images: [{ name: "perspective", mimeType: "image/png", data: "AQID" }] }),
      runProviderCall: (_turn, send) => send(),
    });
    const nextUserParts = JSON.parse(String(fetch.mock.calls[1][1]?.body)).contents.at(-1).parts;
    expect(nextUserParts[0].functionResponse.response).toEqual({ ok: true, data: { views: ["perspective"] } });
    expect(nextUserParts).toContainEqual({ inlineData: { mimeType: "image/png", data: "AQID" } });
    expect(result.summary).toBe("Inspected rendered perspective.");
  });
  it("sends the actual construction-plan fields in its tool declaration", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({
      candidates: [{ content: { role: "model", parts: [{ text: "Ready." }] }, finishReason: "STOP" }],
    }));
    vi.stubGlobal("fetch", fetch);
    await generateWithTools({
      apiKey: input.apiKey, model: input.model, system: input.system, parts: input.parts,
      declarations: ARCHITECTURAL_TOOL_DECLARATIONS, onToolCall: vi.fn(), maxOutputTokens: 200, signal: input.signal,
      runProviderCall: (_turn, send) => send(),
    });
    const body = JSON.parse(String(fetch.mock.calls[0][1]?.body));
    const declaration = body.tools[0].functionDeclarations.find((entry: { name: string }) => entry.name === "create_architectural_program");
    expect(declaration.parametersJsonSchema.properties.plan.properties).toHaveProperty("levels");
  });

  it("does not present text preceding an unfinished tool call as a final answer", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({
      candidates: [{ content: { role: "model", parts: [{ text: "I will inspect it." }, { functionCall: { name: "inspect", args: {} } }] }, finishReason: "STOP" }],
    }));
    vi.stubGlobal("fetch", fetch);
    const dispatch = vi.fn().mockReturnValue({ ok: true });
    const response = await generateWithTools({
      apiKey: input.apiKey, model: input.model, system: input.system, parts: input.parts,
      declarations: [], onToolCall: dispatch, maxTurns: 1, maxOutputTokens: 200, signal: input.signal,
      runProviderCall: (_turn, send) => send(),
    });
    expect(dispatch).toHaveBeenCalledOnce();
    expect(response.summary).toBe("");
  });

  it("rejects an excessive tool-call batch before executing it", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({
      candidates: [{ content: { role: "model", parts: Array.from({ length: 33 }, () => ({ functionCall: { name: "inspect", args: {} } })) }, finishReason: "STOP" }],
    }));
    vi.stubGlobal("fetch", fetch);
    const dispatch = vi.fn();
    await expect(generateWithTools({
      apiKey: input.apiKey, model: input.model, system: input.system, parts: input.parts,
      declarations: [], onToolCall: dispatch, maxOutputTokens: 200, signal: input.signal,
      runProviderCall: (_turn, send) => send(),
    })).rejects.toMatchObject({ code: "invalid_output" });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("requires a reservation around every tool-loop provider call and stops when quota is denied", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({
      candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "inspect", args: {} } }] }, finishReason: "STOP" }],
      usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 6, thoughtsTokenCount: 4 },
    }));
    vi.stubGlobal("fetch", fetch);
    const reserved: number[] = [];
    const tool = vi.fn().mockReturnValue({ ok: true });
    const result = generateWithTools({
      apiKey: input.apiKey, model: input.model, system: input.system, parts: input.parts,
      declarations: [], onToolCall: tool, maxOutputTokens: 200, signal: input.signal,
      runProviderCall: async (turn, send) => {
        reserved.push(turn);
        if (turn === 1) throw new AiError("rate_limited", "Request already in progress.");
        return send();
      },
    });
    await expect(result).rejects.toMatchObject({ code: "rate_limited" });
    expect(reserved).toEqual([0, 1]);
    expect(fetch).toHaveBeenCalledOnce();
    expect(tool).toHaveBeenCalledOnce();
  });

  it("sends labelled multimodal structured output through the SDK and parses token usage", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({
      candidates: [{ content: { role: "model", parts: [{ text: "{\"summary\":\"Studio plan\"}" }] }, finishReason: "STOP" }],
      usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 6, thoughtsTokenCount: 4 },
    }));
    vi.stubGlobal("fetch", fetch);
    await expect(generateJson(input)).resolves.toEqual({ data: { summary: "Studio plan" }, tokensIn: 12, tokensOut: 6, thinkingTokens: 4, model: "gemini-3.5-flash-lite" });
    expect(fetch).toHaveBeenCalledOnce();
    expect(String(fetch.mock.calls[0][0])).toContain("models/gemini-3.5-flash-lite:generateContent");
    const init = fetch.mock.calls[0][1];
    expect(JSON.parse(String(init?.body))).toMatchObject({
      contents: [{ role: "user", parts: input.parts }],
      generationConfig: { responseMimeType: "application/json", responseJsonSchema: { type: "object" }, maxOutputTokens: 200 },
    });
  });

  it("honours the HTTP Retry-After header without automatically retrying quota failures", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({
      error: { message: "Provider detail", status: "RESOURCE_EXHAUSTED", code: 429 },
    }, { status: 429, headers: { "Retry-After": "31" } }));
    vi.stubGlobal("fetch", fetch);
    await expect(generateJson(input)).rejects.toMatchObject({ code: "rate_limited", retryAfter: 31, retryable: false });
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("retries an overloaded (503) request once after a pause, and reports a second 503 as unavailable", async () => {
    vi.useFakeTimers();
    try {
      const overloaded = () => Response.json({ error: { message: "high demand", status: "UNAVAILABLE", code: 503 } }, { status: 503 });
      const ok = () => Response.json({ candidates: [{ content: { role: "model", parts: [{ text: "{\"summary\":\"Plan\"}" }] }, finishReason: "STOP" }] });
      const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(overloaded()).mockResolvedValueOnce(ok());
      vi.stubGlobal("fetch", fetch);
      const first = generateJson(input);
      await vi.advanceTimersByTimeAsync(5000);
      await expect(first).resolves.toMatchObject({ data: { summary: "Plan" } });
      expect(fetch).toHaveBeenCalledTimes(2);

      fetch.mockReset().mockResolvedValueOnce(overloaded()).mockResolvedValueOnce(overloaded());
      const second = expect(generateJson(input)).rejects.toMatchObject({ code: "provider_error", retryable: true });
      await vi.advanceTimersByTimeAsync(5000);
      await second;
      expect(fetch).toHaveBeenCalledTimes(2);
      expect(fetch.mock.calls.every(([url]) => String(url).includes("generativelanguage.googleapis.com"))).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("rejects malformed structured output and does not send an aborted request", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({
      candidates: [{ content: { role: "model", parts: [{ text: "{}" }] }, finishReason: "STOP" }],
      usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 6, thoughtsTokenCount: 4 },
    }));
    vi.stubGlobal("fetch", fetch);
    await expect(generateJson(input)).rejects.toMatchObject({ code: "invalid_output", usage: { tokensIn: 12, tokensOut: 6, thinkingTokens: 4 } });
    await expect(generateJson({ ...input, signal: AbortSignal.abort() })).rejects.toMatchObject({ code: "timeout", retryable: false });
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("reserves and records both HTTP attempts for one overloaded tool turn", async () => {
    vi.useFakeTimers();
    try {
      const fetch = vi.fn<typeof globalThis.fetch>()
        .mockResolvedValueOnce(Response.json({ error: { message: "high demand", status: "UNAVAILABLE", code: 503 } }, { status: 503 }))
        .mockResolvedValueOnce(Response.json({ candidates: [{ content: { role: "model", parts: [{ text: "Recovered." }] }, finishReason: "STOP" }] }));
      vi.stubGlobal("fetch", fetch);
      const promise = generateWithTools({
        apiKey: input.apiKey, model: input.model, system: input.system, parts: input.parts,
        declarations: [], onToolCall: vi.fn(), maxOutputTokens: 200, signal: input.signal,
        runProviderCall: async (turn, send) => {
          expect(turn).toBe(0);
          return send();
        },
      });
      await vi.advanceTimersByTimeAsync(5000);
      const res = await promise;
      expect(fetch).toHaveBeenCalledTimes(2);
      expect(res.summary).toBe("Recovered.");
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not send the overload retry when its reservation is denied", async () => {
    vi.useFakeTimers();
    try {
      const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
        Response.json({ error: { message: "high demand", status: "UNAVAILABLE", code: 503 } }, { status: 503 }),
      );
      vi.stubGlobal("fetch", fetch);
      type Reserve = Parameters<typeof generateWithTools>[0]["runProviderCall"];
      const reserve = vi.fn<Reserve>()
        .mockImplementationOnce((_turn, send) => send())
        .mockRejectedValueOnce(new AiError("rate_limited", "Request already in progress"));
      const result = expect(generateWithTools({
        ...input, declarations: [], onToolCall: vi.fn(), runProviderCall: reserve,
      })).rejects.toMatchObject({ code: "rate_limited" });
      await vi.advanceTimersByTimeAsync(5000);
      await result;
      expect(reserve).toHaveBeenCalledTimes(2);
      expect(fetch).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("retains initial and intermediate visual review parts cleanly without duplicating or dropping images", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(Response.json({
        candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "step_one", args: {} } }] }, finishReason: "STOP" }],
      }))
      .mockResolvedValueOnce(Response.json({
        candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "step_two", args: {} } }] }, finishReason: "STOP" }],
      }))
      .mockResolvedValueOnce(Response.json({
        candidates: [{ content: { role: "model", parts: [{ text: "Critique finished." }] }, finishReason: "STOP" }],
      }));
    vi.stubGlobal("fetch", fetch);
    const reviewQueue = [
      [{ text: "Checkpoint 1" }, { inlineData: { mimeType: "image/png", data: "IMG1" } }],
      [],
    ];
    const result = await generateWithTools({
      ...input,
      maxTurns: 4,
      declarations: [],
      initialReviewParts: [{ text: "Initial look" }, { inlineData: { mimeType: "image/png", data: "IMG0" } }],
      reviewParts: () => reviewQueue.shift() ?? [],
      onToolCall: () => ({ ok: true }),
      runProviderCall: (_turn, send) => send(),
    });
    expect(result.summary).toBe("Critique finished.");
    const turn2Contents = JSON.parse(String(fetch.mock.calls[2][1]?.body)).contents as { role: string; parts: { text?: string; inlineData?: { data: string } }[] }[];
    const allImages = turn2Contents.flatMap((c) => c.parts.flatMap((p) => (p.inlineData ? [p.inlineData.data] : [])));
    // Initial attachment AAAA + IMG0 + IMG1 — each present exactly once across history.
    expect(allImages).toEqual(["AAAA", "IMG0", "IMG1"]);
  });
});
