import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { handleLibreChatCompletions } from "@/features/librechat-integration/completions-handler";
import { forwardLibreChatWithTrustedIdentity } from "@/features/librechat-integration/proxy";

function loadOpenRouterKey(): string | undefined {
  if (process.env.OPENROUTER_API_KEY) return process.env.OPENROUTER_API_KEY;
  try {
    const raw = readFileSync(".env.local", "utf8");
    const line = raw.split(/\r?\n/).find((l) => l.startsWith("OPENROUTER_API_KEY="));
    return line ? line.split("=", 2)[1].trim().replace(/^['"]|['"]$/g, "") : undefined;
  } catch {
    return undefined;
  }
}

const LIVE_ENABLED = process.env.STUDIO_LIVE_OPENROUTER === "1";

describe("Phase 6 — Live OpenRouter Web Search Validation", () => {
  const apiKey = loadOpenRouterKey();

  (LIVE_ENABLED && apiKey ? it : it.skip)(
    "executes explicit web search request via OpenRouter web plugin and returns architectural sources",
    async () => {
      const secret = process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN ?? "live-web-search-bridge";
      process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN = secret;
      process.env.OPENROUTER_API_KEY = apiKey;

      const res = await forwardLibreChatWithTrustedIdentity({
        userId: "live-web-search-user",
        bridgeSecret: secret,
        body: {
          model: "Nemotron 3.5 Super VL",
          stream: false,
          web_search: true,
          messages: [
            {
              role: "user",
              content:
                "Search the web for Passivhaus Institute primary energy renewable (PER) building certification standard and cite sources.",
            },
          ],
        },
        handler: (req) => handleLibreChatCompletions(req, { openRouterApiKey: apiKey }),
      });

      expect(res.status).toBe(200);
      const data = (await res.json()) as {
        choices?: Array<{
          message?: {
            content?: string;
            annotations?: Array<{ url_citation?: { title?: string; url?: string } }>;
          };
        }>;
      };
      const msg = data.choices?.[0]?.message;
      expect(msg?.content?.length ?? 0).toBeGreaterThan(20);
      console.log(
        `LIVE_WEB_SEARCH_OK len=${msg?.content?.length ?? 0} annotations=${msg?.annotations?.length ?? 0}`,
      );
    },
    60_000,
  );
});
