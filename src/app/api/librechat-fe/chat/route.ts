import { NextResponse } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { handleLibreChatCompletions } from "@/features/librechat-integration/completions-handler";
import { forwardLibreChatWithTrustedIdentity } from "@/features/librechat-integration/proxy";
import { getConfiguredBridgeSecret } from "@/features/librechat-integration/bridge-secret";
import { buildProductionLibreChatDeps } from "@/features/librechat-integration/tool-deps";

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const secret = getConfiguredBridgeSecret();
  if (!secret) {
    return NextResponse.json({ error: "Studio chat is not configured." }, { status: 503 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const bodyRecord = (body && typeof body === "object" ? body : {}) as {
    projectId?: string;
    targetArtifactId?: string;
    conversationId?: string;
  };
  const supabase = await supabaseServer();
  const deps = buildProductionLibreChatDeps({
    supabase,
    userId: user.id,
    projectId: typeof bodyRecord.projectId === "string" ? bodyRecord.projectId : undefined,
    targetArtifactId: typeof bodyRecord.targetArtifactId === "string" ? bodyRecord.targetArtifactId : undefined,
    conversationId: typeof bodyRecord.conversationId === "string" ? bodyRecord.conversationId : undefined,
  });

  return forwardLibreChatWithTrustedIdentity({
    userId: user.id,
    bridgeSecret: secret,
    body,
    signal: request.signal,
    handler: (req) => handleLibreChatCompletions(req, deps),
  });
}
