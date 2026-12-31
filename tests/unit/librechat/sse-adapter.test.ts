import { describe, expect, it } from "vitest";
import {
  translateOpenAiSseToLibreChatStream,
  type LibreChatStreamContext,
} from "@/features/librechat-integration/sse-adapter";

const CTX: LibreChatStreamContext = {
  conversationId: "conv-123",
  userMessageId: "msg-user-1",
  parentMessageId: "00000000-0000-0000-0000-000000000000",
  assistantMessageId: "msg-asst-1",
  userText: "Hello Studio",
  endpoint: "Studio",
  model: "nvidia/nemotron-3-ultra-550b-a55b:free",
  sender: "Studio",
};

function makeStream(chunks: string[]): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const c of chunks) controller.enqueue(enc.encode(c));
      controller.close();
    },
  });
}

async function readEvents(stream: ReadableStream<Uint8Array>): Promise<Array<Record<string, unknown>>> {
  const dec = new TextDecoder();
  const reader = stream.getReader();
  let full = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    full += dec.decode(value, { stream: true });
  }
  full += dec.decode();
  return full
    .split("\n\n")
    .map((block) => block.split("\n").find((l) => l.startsWith("data: ")))
    .filter((l): l is string => Boolean(l))
    .map((l) => JSON.parse(l.slice(6)) as Record<string, unknown>);
}

describe("LibreChat v0.9.0 SSE protocol adapter", () => {
  it("translates normal multi-chunk OpenAI SSE into created -> message -> final frames", async () => {
    const upstream = makeStream([
      'data: {"choices":[{"delta":{"role":"assistant","content":""},"finish_reason":null}]}\n\n',
      'data: {"choices":[{"delta":{"content":"Hello "},"finish_reason":null}]}\n\n',
      'data: {"choices":[{"delta":{"content":"Zuhaira!"},"finish_reason":null}]}\n\n',
      'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n',
      "data: [DONE]\n\n",
    ]);

    const events = await readEvents(translateOpenAiSseToLibreChatStream(upstream, CTX));
    expect(events[0]?.created).toBe(true);
    expect(events[1]).toMatchObject({ message: true, text: "Hello " });
    expect(events[2]).toMatchObject({ message: true, text: "Hello Zuhaira!" });
    expect(events[3]?.final).toBe(true);
    expect((events[3]?.responseMessage as { text: string }).text).toBe("Hello Zuhaira!");
    expect((events[3]?.responseMessage as { error: boolean }).error).toBe(false);
    expect(JSON.stringify(events)).not.toContain('"choices"');
  });

  it("handles split TCP frames, multiple frames per chunk, and UTF-8 emoji", async () => {
    const upstream = makeStream([
      'data: {"choices":[{"delta":{"con',
      'tent":"Hi "}}]}\n\ndata: {"choices":[{"delta":{"content":"🔥"}}]}\n\ndata: [DONE]\n\n',
    ]);

    const events = await readEvents(translateOpenAiSseToLibreChatStream(upstream, CTX));
    expect(events.some((e) => e.message === true && e.text === "Hi ")).toBe(true);
    expect(events.some((e) => e.message === true && e.text === "Hi 🔥")).toBe(true);
    expect((events[events.length - 1]?.responseMessage as { text: string }).text).toBe("Hi 🔥");
  });

  it("propagates provider errors as LibreChat error final frames", async () => {
    const upstream = makeStream([
      'data: {"error":{"message":"Upstream rate limit"}}\n\n',
    ]);

    const events = await readEvents(translateOpenAiSseToLibreChatStream(upstream, CTX));
    const last = events[events.length - 1];
    expect(last?.final).toBe(true);
    expect(last?.error).toBe(true);
    expect((last?.responseMessage as { text: string }).text).toBe("Upstream rate limit");
  });

  it("emits aborted final frame when client signal is already aborted", async () => {
    const ac = new AbortController();
    ac.abort();
    const upstream = makeStream(['data: {"choices":[{"delta":{"content":"Hi"}}]}\n\n']);
    const events = await readEvents(translateOpenAiSseToLibreChatStream(upstream, CTX, ac.signal));
    expect(events[events.length - 1]?.final).toBe(true);
    expect(events[events.length - 1]?.aborted).toBe(true);
  });
});
