import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import {
  executeSingleRequestLunaBenchmark,
  SINGLE_REQUEST_CEILING_NANO,
  SINGLE_REQUEST_DEFAULT_FIXTURE,
  SINGLE_REQUEST_ENDPOINT,
  type HttpTransport,
} from "./support/luna-single-request";
import { renderModelViews } from "@/lib/geometry/software-render";

function loadOpenAiKeyFromEnv(): string {
  if (process.env.OPENAI_API_KEY?.trim()) return process.env.OPENAI_API_KEY.trim();
  if (existsSync(".env.local")) {
    for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
      const m = line.match(/^OPENAI_API_KEY=(.*)$/);
      if (m) return m[1].trim().replace(/^["']|["']$/g, "");
    }
  }
  return "";
}

it.skipIf(process.env.STUDIO_LUNA_SINGLE_LIVE_EXECUTE !== "1")(
  "executes exactly ONE live gpt-6-luna request against complex-house.jpg within $0.25",
  async () => {
    const outDir = join(process.cwd(), "test-results", "luna-single-request-live");
    mkdirSync(outDir, { recursive: true });
    const apiKey = loadOpenAiKeyFromEnv();
    expect(apiKey.length).toBeGreaterThanOrEqual(10);

    const networkFetch = globalThis.fetch;
    let transportCalls = 0;
    const rawResponses: { status: number; bodyText: string }[] = [];

    const transport: HttpTransport = async (url, init) => {
      transportCalls++;
      if (transportCalls > 1) {
        throw new Error("ABORT: Attempted more than 1 outbound HTTP request.");
      }
      expect(url).toBe(SINGLE_REQUEST_ENDPOINT);
      expect(init.method).toBe("POST");
      expect(init.redirect).toBe("error");
      const res = await networkFetch(url, init);
      const cloneText = await res.clone().text();
      rawResponses.push({ status: res.status, bodyText: cloneText });
      return res;
    };

    const result = await executeSingleRequestLunaBenchmark({
      directory: outDir,
      apiKey,
      fixturePath: SINGLE_REQUEST_DEFAULT_FIXTURE,
      maxBudgetNanodollars: SINGLE_REQUEST_CEILING_NANO,
      timeoutMs: 90_000,
      transport,
    });

    expect(transportCalls).toBe(1);
    writeFileSync(join(outDir, "raw-response.json"), JSON.stringify(rawResponses, null, 2));
    writeFileSync(join(outDir, "execution-result.json"), JSON.stringify(result, null, 2));

    if (result.ok && result.assessment.geometry) {
      const views = renderModelViews(result.assessment.geometry, ["axonometric", "top"], { width: 800, height: 560 });
      for (const v of views) {
        writeFileSync(join(outDir, `complex-house-luna-${v.view}.png`), Buffer.from(v.pngBase64, "base64"));
      }
    }

    console.log("LUNA_LIVE_SUMMARY=" + JSON.stringify({
      ok: result.ok,
      code: result.ok ? "completed" : result.code,
      reason: result.ok ? "ok" : result.reason,
      httpStatus: result.ok ? result.status : result.httpStatus,
      outboundRequests: result.outboundRequests,
      transportCalls,
      model: result.ok ? result.model : "gpt-6-luna",
      reservedNanodollars: result.reservedNanodollars,
      actualNanodollars: result.actualNanodollars,
      remainingNanodollars: result.remainingNanodollars,
      usage: result.ok ? result.usage : null,
      assessmentSummary: result.ok ? {
        validSchema: result.assessment.validSchema,
        identifiableSpaces: result.assessment.identifiableSpaces,
        wallOrBoundaryRelationships: result.assessment.wallOrBoundaryRelationships,
        openingsDetected: result.assessment.openingsDetected,
        circulationDetected: result.assessment.circulationDetected,
        ambiguitiesRecorded: result.assessment.ambiguitiesRecorded,
        missingInfoRecorded: result.assessment.missingInfoRecorded,
        conflictsRecorded: result.assessment.conflictsRecorded,
        unsupportedDimensionsInvented: result.assessment.unsupportedDimensionsInvented,
        confidenceCounts: result.assessment.confidenceCounts,
        geometryConstructed: result.assessment.geometryConstructed,
        accuracyApproved: result.assessment.accuracyApproved,
        visualEvaluated: result.assessment.visualEvaluated,
        validationErrors: result.assessment.validation?.errors ?? null,
        validationWarnings: result.assessment.validation?.warnings ?? null,
        notes: result.assessment.notes,
      } : null,
    }, null, 2));
  },
  120_000,
);

it.skipIf(process.env.STUDIO_LUNA_SINGLE_LIVE_2_EXECUTE !== "1")(
  "executes Attempt 2 (ONE live gpt-6-luna request) in separate dir within $0.49 cumulative cap",
  async () => {
    const priorLedgerPath = join(process.cwd(), "test-results", "luna-single-request-live", "budget.json");
    const priorLedger = JSON.parse(readFileSync(priorLedgerPath, "utf8")) as {
      attempts: { reservedNanodollars: number; actualNanodollars: number | null }[];
    };
    const priorWorstCaseNano = priorLedger.attempts.reduce(
      (sum, a) => sum + (a.actualNanodollars ?? a.reservedNanodollars),
      0,
    );
    const CUMULATIVE_CAP_NANO = 490_000_000;
    const remainingCumulativeNano = CUMULATIVE_CAP_NANO - priorWorstCaseNano;
    expect(remainingCumulativeNano).toBeGreaterThanOrEqual(SINGLE_REQUEST_CEILING_NANO);

    const outDir = join(process.cwd(), "test-results", "luna-single-request-live-2");
    mkdirSync(outDir, { recursive: true });
    const apiKey = loadOpenAiKeyFromEnv();
    expect(apiKey.length).toBeGreaterThanOrEqual(10);

    const networkFetch = globalThis.fetch;
    let transportCalls = 0;
    const rawResponses: { status: number; bodyText: string }[] = [];

    const transport: HttpTransport = async (url, init) => {
      transportCalls++;
      if (transportCalls > 1) {
        throw new Error("ABORT: Attempted more than 1 outbound HTTP request.");
      }
      expect(url).toBe(SINGLE_REQUEST_ENDPOINT);
      expect(init.method).toBe("POST");
      expect(init.redirect).toBe("error");
      const parsedBody = JSON.parse(String(init.body));
      expect(parsedBody.model).toBe("gpt-6-luna");
      expect(parsedBody.tools).toBeUndefined();
      expect(parsedBody.text?.format?.type).toBe("json_object");
      const textPart = parsedBody.input?.[0]?.content?.find((p: { type: string }) => p.type === "input_text");
      const imgPart = parsedBody.input?.[0]?.content?.find((p: { type: string }) => p.type === "input_image");
      expect(textPart?.text).toMatch(/\bjson\b/i);
      expect(imgPart?.image_url).toMatch(/^data:image\/jpeg;base64,/);

      const res = await networkFetch(url, init);
      const cloneText = await res.clone().text();
      rawResponses.push({ status: res.status, bodyText: cloneText });
      return res;
    };

    const result = await executeSingleRequestLunaBenchmark({
      directory: outDir,
      apiKey,
      fixturePath: SINGLE_REQUEST_DEFAULT_FIXTURE,
      maxBudgetNanodollars: SINGLE_REQUEST_CEILING_NANO,
      timeoutMs: 90_000,
      transport,
    });

    expect(transportCalls).toBe(1);
    writeFileSync(join(outDir, "raw-response.json"), JSON.stringify(rawResponses, null, 2));
    writeFileSync(join(outDir, "execution-result.json"), JSON.stringify(result, null, 2));

    if (result.ok && result.assessment.geometry) {
      const views = renderModelViews(result.assessment.geometry, ["axonometric", "top"], { width: 800, height: 560 });
      for (const v of views) {
        writeFileSync(join(outDir, `complex-house-luna-${v.view}.png`), Buffer.from(v.pngBase64, "base64"));
      }
    }

    const attempt2Nano = result.actualNanodollars || result.reservedNanodollars;
    console.log("LUNA_LIVE_2_SUMMARY=" + JSON.stringify({
      ok: result.ok,
      code: result.ok ? "completed" : result.code,
      reason: result.ok ? "ok" : result.reason,
      httpStatus: result.ok ? result.status : result.httpStatus,
      outboundRequests: result.outboundRequests,
      transportCalls,
      model: result.ok ? result.model : "gpt-6-luna",
      reservedNanodollars: result.reservedNanodollars,
      actualNanodollars: result.actualNanodollars,
      priorWorstCaseNano,
      cumulativeNano: priorWorstCaseNano + attempt2Nano,
      remainingCumulativeNano: CUMULATIVE_CAP_NANO - (priorWorstCaseNano + attempt2Nano),
      usage: result.ok ? result.usage : null,
      assessmentSummary: result.ok ? {
        validSchema: result.assessment.validSchema,
        identifiableSpaces: result.assessment.identifiableSpaces,
        wallOrBoundaryRelationships: result.assessment.wallOrBoundaryRelationships,
        openingsDetected: result.assessment.openingsDetected,
        circulationDetected: result.assessment.circulationDetected,
        ambiguitiesRecorded: result.assessment.ambiguitiesRecorded,
        missingInfoRecorded: result.assessment.missingInfoRecorded,
        conflictsRecorded: result.assessment.conflictsRecorded,
        unsupportedDimensionsInvented: result.assessment.unsupportedDimensionsInvented,
        confidenceCounts: result.assessment.confidenceCounts,
        geometryConstructed: result.assessment.geometryConstructed,
        accuracyApproved: result.assessment.accuracyApproved,
        visualEvaluated: result.assessment.visualEvaluated,
        validationErrors: result.assessment.validation?.errors ?? null,
        validationWarnings: result.assessment.validation?.warnings ?? null,
        notes: result.assessment.notes,
      } : null,
    }, null, 2));
  },
  120_000,
);
