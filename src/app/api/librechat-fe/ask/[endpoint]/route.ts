import { NextResponse } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { appendChatMessage, createConversation, getConversation } from "@/features/chat/store";
import { UUID_RE } from "@/features/projects/helpers";
import { handleLibreChatCompletions } from "@/features/librechat-integration/completions-handler";
import { forwardLibreChatWithTrustedIdentity } from "@/features/librechat-integration/proxy";
import { registerActiveGeneration } from "@/features/librechat-integration/active-generations";

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: {
    text?: string;
    conversationId?: string;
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
  }

  await appendChatMessage(supabase, {
    conversationId,
    role: "user",
    content: text,
  });

  const secret = process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN ?? "studio-local-fe-bridge";
  if (!process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN) {
    process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN = secret;
  }

  const generation = registerActiveGeneration(user.id, conversationId, request.signal);

  let upstream: Response;
  try {
    upstream = await forwardLibreChatWithTrustedIdentity({
      userId: user.id,
      bridgeSecret: secret,
      signal: generation.signal,
      body: {
        model: body.model ?? "Sonnet 5.6",
        reasoning_effort: body.reasoning_effort,
        stream: true,
        conversationId,
        targetArtifactId: body.targetArtifactId,
        messages: [{ role: "user", content: text }],
      },
      handler: (req) => handleLibreChatCompletions(req),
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
  const decoder = new TextDecoder();
  let accumulated = "";
  let persisted = false;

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
          const chunkText = decoder.decode(value, { stream: true });
          for (const line of chunkText.split("\n")) {
            if (!line.startsWith("data: ")) continue;
            const payload = line.slice(6).trim();
            if (payload === "[DONE]") continue;
            try {
              const parsed = JSON.parse(payload) as {
                choices?: Array<{ delta?: { content?: string } }>;
              };
              accumulated += parsed.choices?.[0]?.delta?.content ?? "";
            } catch {
              // ignore partial JSON line
            }
          }
        }
        if (!persisted && accumulated.trim().length > 0 && !generation.signal.aborted && !request.signal.aborted) {
          persisted = true;
          await appendChatMessage(supabase, {
            conversationId: conversationId!,
            role: "assistant",
            content: accumulated,
          });
        }
        controller.close();
      } catch (err) {
        if (generation.signal.aborted) {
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

  return new Response(stream, {
    status: upstream.status,
    headers: {
      "Content-Type": upstream.headers.get("Content-Type") ?? "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
    },
  });
}
