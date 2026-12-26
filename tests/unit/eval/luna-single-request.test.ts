import { mkdtempSync, openSync, readFileSync, rmSync, writeFileSync, closeSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  executeSingleRequestLunaBenchmark,
  SINGLE_REQUEST_CEILING_NANO,
  SINGLE_REQUEST_DEFAULT_FIXTURE,
  SINGLE_REQUEST_ENDPOINT,
  SINGLE_REQUEST_LUNA_MODEL,
  type HttpTransport,
} from "../../eval/support/luna-single-request";
import { floorPlanCases, tracedAnalysis } from "../../fixtures/real-floor-plans/traces";

const dirs: string[] = [];
function tempDir() {
  const d = mkdtempSync(join(tmpdir(), "studio-luna-single-req-"));
  dirs.push(d);
  return d;
}

afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe("isolated single-request Luna (gpt-6-luna) harness", () => {
  it("produces exactly ONE outbound HTTP request with gpt-6-luna, image input, zero tools, and evaluates geometry/accuracy cleanly", async () => {
    const dir = tempDir();
    const complexCase = floorPlanCases.find((c) => c.file === "complex-house.jpg")!;
    const mockAnalysis = tracedAnalysis(complexCase);
    const transport = vi.fn<HttpTransport>(async () =>
      Response.json({
        status: "completed",
        model: SINGLE_REQUEST_LUNA_MODEL,
        service_tier: "default",
        output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(mockAnalysis) }] }],
        usage: { input_tokens: 4200, output_tokens: 650, output_tokens_details: { reasoning_tokens: 120 } },
      }),
    );

    const res = await executeSingleRequestLunaBenchmark({
      directory: dir,
      apiKey: "test-openai-key-never-real",
      fixturePath: SINGLE_REQUEST_DEFAULT_FIXTURE,
      transport,
    });

    expect(transport).toHaveBeenCalledTimes(1);
    const [url, init] = transport.mock.calls[0];
    expect(url).toBe(SINGLE_REQUEST_ENDPOINT);
    expect(init.method).toBe("POST");
    expect(init.redirect).toBe("error");
    const body = JSON.parse(String(init.body));
    expect(body.model).toBe("gpt-6-luna");
    expect(body.tools).toBeUndefined();
    expect(body.text?.format?.type).toBe("json_object");
    const userContent = body.input[0].content;
    const textPart = userContent.find((p: { type: string }) => p.type === "input_text");
    expect(textPart).toBeDefined();
    expect(textPart.text).toMatch(/\bjson\b/i);
    const imgPart = userContent.find((p: { type: string }) => p.type === "input_image");
    expect(imgPart).toBeDefined();
    expect(imgPart.image_url).toMatch(/^data:image\/jpeg;base64,/);

    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error("Expected success");
    expect(res.outboundRequests).toBe(1);
    expect(res.actualNanodollars).toBe(4200 * 138 + 650 * 550);
    expect(res.remainingNanodollars).toBe(SINGLE_REQUEST_CEILING_NANO - res.actualNanodollars);
    expect(res.assessment.validSchema).toBe(true);
    expect(res.assessment.identifiableSpaces).toBe(7);
    expect(res.assessment.geometryConstructed).toBe(true);
    expect(res.assessment.accuracyApproved).toBe(true);
    expect(res.assessment.visualEvaluated).toBe(false);

    // Ledger persists consumed execution and never logs the API key.
    const rawLedger = readFileSync(join(dir, "budget.json"), "utf8");
    expect(rawLedger).not.toContain("test-openai-key-never-real");
    expect(JSON.parse(rawLedger).consumedExecutions).toBe(1);
  });

  it("rejects a function_call response immediately without a second HTTP request", async () => {
    const dir = tempDir();
    const transport = vi.fn<HttpTransport>(async () =>
      Response.json({
        status: "completed",
        model: SINGLE_REQUEST_LUNA_MODEL,
        output: [{ type: "function_call", name: "create_spatial_program", call_id: "fc_1", arguments: "{}" }],
        usage: { input_tokens: 3000, output_tokens: 80 },
      }),
    );

    const res = await executeSingleRequestLunaBenchmark({
      directory: dir,
      apiKey: "test-openai-key-never-real",
      transport,
    });

    expect(transport).toHaveBeenCalledTimes(1);
    expect(res).toMatchObject({ ok: false, code: "function_call_rejected", outboundRequests: 1 });
  });

  it("stops on status=incomplete without triggering continuation requests", async () => {
    const dir = tempDir();
    const transport = vi.fn<HttpTransport>(async () =>
      Response.json({
        status: "incomplete",
        model: SINGLE_REQUEST_LUNA_MODEL,
        output: [{ type: "message", content: [{ type: "output_text", text: "{\"partial\":true" }] }],
        usage: { input_tokens: 3000, output_tokens: 4096 },
      }),
    );

    const res = await executeSingleRequestLunaBenchmark({
      directory: dir,
      apiKey: "test-openai-key-never-real",
      transport,
    });

    expect(transport).toHaveBeenCalledTimes(1);
    expect(res).toMatchObject({ ok: false, code: "incomplete_response", outboundRequests: 1 });
  });

  it("does not retry on timeout or network failure", async () => {
    const dirTimeout = tempDir();
    const timeoutTransport = vi.fn<HttpTransport>(async (_url, init) => {
      await new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      });
      return Response.json({});
    });
    const r1 = await executeSingleRequestLunaBenchmark({
      directory: dirTimeout,
      apiKey: "test-openai-key-never-real",
      timeoutMs: 100,
      transport: timeoutTransport,
    });
    expect(timeoutTransport).toHaveBeenCalledTimes(1);
    expect(r1).toMatchObject({ ok: false, code: "timeout", outboundRequests: 1 });

    const dirNet = tempDir();
    const netTransport = vi.fn<HttpTransport>(async () => {
      throw new TypeError("fetch failed");
    });
    const r2 = await executeSingleRequestLunaBenchmark({
      directory: dirNet,
      apiKey: "test-openai-key-never-real",
      transport: netTransport,
    });
    expect(netTransport).toHaveBeenCalledTimes(1);
    expect(r2).toMatchObject({ ok: false, code: "network_error", outboundRequests: 1 });
  });

  it("blocks concurrent execution via run.lock and rejects a second benchmark execution", async () => {
    const dir = tempDir();
    const lockPath = join(dir, "run.lock");
    const fd = openSync(lockPath, "wx");
    writeFileSync(fd, "99999");
    closeSync(fd);

    const transport = vi.fn<HttpTransport>(async () => Response.json({ status: "completed", output: [] }));
    const concurrent = await executeSingleRequestLunaBenchmark({
      directory: dir,
      apiKey: "test-openai-key-never-real",
      transport,
    });
    expect(concurrent).toMatchObject({ ok: false, code: "concurrent_execution_blocked", outboundRequests: 0 });
    expect(transport).toHaveBeenCalledTimes(0);

    // Clear stale lock and run 1 valid execution, then confirm 2nd execution is rejected.
    rmSync(lockPath);
    const okTransport = vi.fn<HttpTransport>(async () =>
      Response.json({
        status: "completed",
        model: SINGLE_REQUEST_LUNA_MODEL,
        output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(tracedAnalysis(floorPlanCases[1])) }] }],
        usage: { input_tokens: 1000, output_tokens: 200 },
      }),
    );
    const first = await executeSingleRequestLunaBenchmark({
      directory: dir,
      apiKey: "test-openai-key-never-real",
      transport: okTransport,
    });
    expect(first.ok).toBe(true);
    expect(okTransport).toHaveBeenCalledTimes(1);

    const second = await executeSingleRequestLunaBenchmark({
      directory: dir,
      apiKey: "test-openai-key-never-real",
      transport: okTransport,
    });
    expect(second).toMatchObject({ ok: false, code: "second_execution_rejected", outboundRequests: 0 });
    expect(okTransport).toHaveBeenCalledTimes(1);
  });

  it("rejects missing credentials and insufficient budget ceiling before any transport call", async () => {
    const dir = tempDir();
    const transport = vi.fn<HttpTransport>(async () => Response.json({}));

    const missingCreds = await executeSingleRequestLunaBenchmark({
      directory: dir,
      apiKey: "",
      transport,
    });
    expect(missingCreds).toMatchObject({ ok: false, code: "missing_credentials", outboundRequests: 0 });

    const tooSmallBudget = await executeSingleRequestLunaBenchmark({
      directory: dir,
      apiKey: "test-openai-key-never-real",
      maxBudgetNanodollars: 1_000, // far below conservative reservation
      transport,
    });
    expect(tooSmallBudget).toMatchObject({ ok: false, code: "budget_exceeded", outboundRequests: 0 });
    expect(transport).toHaveBeenCalledTimes(0);
  });
});
