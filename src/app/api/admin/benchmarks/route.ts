import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/admin/auth";
import { persistAdminAudit } from "@/lib/admin/audit-log";
import { getChatAgentSystem, getEffectiveStudioPersonalitySystem } from "@/lib/chat/system-prompts";
import { ConversationMemoryRuntime } from "@/lib/memory/conversation-memory";

export const dynamic = "force-dynamic";

const REPORTS_DIR = path.join(process.cwd(), "docs", "reports");

export async function GET(request: Request) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const selected = url.searchParams.get("report")?.trim();

  let reports: Array<{ name: string; bytes: number; updatedAt: string }> = [];
  if (existsSync(REPORTS_DIR)) {
    reports = readdirSync(REPORTS_DIR)
      .filter((f) => f.endsWith(".md"))
      .map((name) => {
        const st = statSync(path.join(REPORTS_DIR, name));
        return { name, bytes: st.size, updatedAt: st.mtime.toISOString() };
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  let reportContent: string | null = null;
  if (selected && /^[A-Za-z0-9_.-]+\.md$/.test(selected)) {
    const safePath = path.join(REPORTS_DIR, path.basename(selected));
    if (existsSync(safePath)) {
      reportContent = readFileSync(safePath, "utf8").slice(0, 40000);
    }
  }

  return NextResponse.json(
    {
      reports,
      selectedReport: selected || null,
      reportContent,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  let body: { kind?: string; confirmPaidOrLive?: boolean };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const kind = body.kind ?? "local_prompt_memory_check";

  if (kind === "live_api_test" && body.confirmPaidOrLive !== true) {
    return NextResponse.json(
      { error: "Explicit confirmation (confirmPaidOrLive: true) is required before running live API experiments." },
      { status: 400 },
    );
  }

  if (kind === "live_api_test") {
    await persistAdminAudit(auth.supabase, auth.user.id, {
      actor: auth.user.email ?? auth.user.id,
      action: "benchmark.live_blocked_local",
      target: kind,
      summary: "Live API experiment gated: use CLI harness or enabled provider credentials.",
    });
    return NextResponse.json({
      ok: true,
      kind,
      status: "gated",
      costUsd: 0,
      message: "Confirmation recorded. Live external API calls are disabled inside the local Control Centre endpoint to prevent accidental spend; use Studio's free-tier CLI benchmark harness for live runs.",
    });
  }

  // Real $0 local prompt & memory isolation benchmark
  const startedAt = Date.now();
  const sysPrompt = getChatAgentSystem();
  const personality = getEffectiveStudioPersonalitySystem();

  const rt = new ConversationMemoryRuntime();
  rt.saveMemory({
    id: "g1",
    userId: "bench-user",
    scope: "global",
    conversationId: null,
    category: "profile",
    content: "B.Arch student",
    source: "benchmark",
    updatedAt: new Date().toISOString(),
  });
  rt.saveMemory({
    id: "c1",
    userId: "bench-user",
    scope: "conversation",
    conversationId: "conv-a",
    category: "fact",
    content: "Courtyard width 8m",
    source: "benchmark",
    updatedAt: new Date().toISOString(),
  });
  rt.saveMemory({
    id: "c2",
    userId: "bench-user",
    scope: "conversation",
    conversationId: "conv-b",
    category: "fact",
    content: "Roof skylight 12m",
    source: "benchmark",
    updatedAt: new Date().toISOString(),
  });
  const resA = rt.retrieve("bench-user", "conv-a");
  const isolationPassed =
    resA.globalMemories.length === 1 &&
    resA.conversationMemories.length === 1 &&
    resA.conversationMemories[0].id === "c1" &&
    resA.excludedCount === 1;

  const durationMs = Date.now() - startedAt;

  await persistAdminAudit(auth.supabase, auth.user.id, {
    actor: auth.user.email ?? auth.user.id,
    action: "benchmark.local_run",
    target: kind,
    summary: `Ran $0 local prompt/memory benchmark (${isolationPassed ? "PASS" : "FAIL"}, ${durationMs}ms).`,
    metadata: { status: isolationPassed ? "passed" : "failed", durationMs, costUsd: 0 },
  });

  return NextResponse.json({
    ok: true,
    kind,
    status: isolationPassed ? "passed" : "failed",
    costUsd: 0,
    durationMs,
    metrics: {
      systemPromptChars: sysPrompt.length,
      estimatedSystemTokens: Math.ceil(sysPrompt.length / 4),
      personalityChars: personality.length,
      estimatedPersonalityTokens: Math.ceil(personality.length / 4),
      memoryIsolationPassed: isolationPassed,
      excludedCrossConversationRecords: resA.excludedCount,
    },
  });
}
