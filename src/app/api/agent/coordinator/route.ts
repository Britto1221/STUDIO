import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isAllowedSameOriginStrict } from "@/lib/security/origin";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { AgentActionSchema, executeAgentAction, getAgentSummary } from "@/lib/agent/agent-service";

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_BODY_BYTES = 64_000;
const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const url = new URL(request.url);
  const sessionId = z.uuid().safeParse(url.searchParams.get("sessionId"));
  if (!sessionId.success) return NextResponse.json({ error: "Invalid session id" }, { status: 400, headers: NO_STORE });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401, headers: NO_STORE });
  const supabase = await supabaseServer();
  const summary = await getAgentSummary(supabase, user.id, sessionId.data);
  return NextResponse.json({ summary }, { headers: NO_STORE });
}

export async function POST(request: Request) {
  if (!isAllowedSameOriginStrict(request)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403, headers: NO_STORE });
  }
  const contentType = request.headers.get("content-type") ?? "";
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    return NextResponse.json({ error: "Expected application/json" }, { status: 415, headers: NO_STORE });
  }
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401, headers: NO_STORE });
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Request body too large" }, { status: 413, headers: NO_STORE });
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400, headers: NO_STORE });
  }
  const parsed = AgentActionSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false, code: "bad_request", message: "The architectural agent request could not be validated.",
        issues: parsed.error.issues.slice(0, 8).map((issue) => ({ path: issue.path.join("."), message: issue.message })),
      },
      { status: 400, headers: NO_STORE },
    );
  }
  const supabase = await supabaseServer();
  const result = await executeAgentAction(supabase, user.id, parsed.data);
  const status = result.ok ? 200
    : result.code === "not_found" ? 404
      : result.code === "version_conflict" ? 409
        : result.code === "consent_required" || result.code === "authorization_required" ? 403
          : result.code === "bad_request" || result.code === "drawing_required" ? 400
            : 200;
  return NextResponse.json(result, { status, headers: NO_STORE });
}
