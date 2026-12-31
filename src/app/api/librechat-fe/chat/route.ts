import { NextResponse } from "next/server";
import { currentUser } from "@/lib/supabase/server";
import { handleLibreChatCompletions } from "@/features/librechat-integration/completions-handler";
import { forwardLibreChatWithTrustedIdentity } from "@/features/librechat-integration/proxy";
import { getConfiguredBridgeSecret } from "@/features/librechat-integration/bridge-secret";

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

  return forwardLibreChatWithTrustedIdentity({
    userId: user.id,
    bridgeSecret: secret,
    body,
    signal: request.signal,
    handler: (req) => handleLibreChatCompletions(req),
  });
}
