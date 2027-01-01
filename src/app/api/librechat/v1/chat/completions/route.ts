import { handleLibreChatCompletions } from "@/features/librechat-integration/completions-handler";
import { getConfiguredBridgeSecret } from "@/features/librechat-integration/bridge-secret";
import { verifyStudioUserAssertion } from "@/features/librechat-integration/identity";
import { buildProductionLibreChatDeps } from "@/features/librechat-integration/tool-deps";
import { isSupabaseConfigured } from "@/lib/env";
import { supabaseServer } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const secret = getConfiguredBridgeSecret();
  const assertionHeader = request.headers.get("x-studio-user-assertion")?.trim() ?? "";
  const verified =
    secret && assertionHeader ? verifyStudioUserAssertion(assertionHeader, secret) : null;

  if (verified?.ok && isSupabaseConfigured()) {
    const supabase = await supabaseServer();
    const deps = buildProductionLibreChatDeps({
      supabase,
      userId: verified.claims.sub,
    });
    return handleLibreChatCompletions(request, deps);
  }

  return handleLibreChatCompletions(request);
}
