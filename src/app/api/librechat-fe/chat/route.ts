import { NextResponse } from "next/server";
import { currentUser } from "@/lib/supabase/server";
import { handleLibreChatCompletions } from "@/features/librechat-integration/completions-handler";
import { forwardLibreChatWithTrustedIdentity } from "@/features/librechat-integration/proxy";

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const secret = process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN ?? "studio-local-fe-bridge";
  if (!process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN) {
    process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN = secret;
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
