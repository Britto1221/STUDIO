import { randomUUID } from "node:crypto";
import { signStudioUserAssertion } from "./identity";

export interface ProxyForwardOptions {
  userId: string;
  bridgeSecret: string;
  body: unknown;
  signal?: AbortSignal;
  handler: (request: Request) => Promise<Response>;
}

/**
 * Server-side trusted identity proxy: signs a short-lived user assertion
 * from the authenticated Studio user ID and forwards to the completions handler.
 */
export async function forwardLibreChatWithTrustedIdentity(opts: ProxyForwardOptions): Promise<Response> {
  const assertion = signStudioUserAssertion(
    {
      sub: opts.userId,
      iss: "librechat-bridge",
      aud: "studio-backend",
      exp: Math.floor(Date.now() / 1000) + 60,
      jti: randomUUID(),
    },
    opts.bridgeSecret,
  );

  const req = new Request("http://localhost/api/librechat/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${opts.bridgeSecret}`,
      "x-studio-user-assertion": assertion,
    },
    body: JSON.stringify(opts.body),
    signal: opts.signal,
  });

  return opts.handler(req);
}
