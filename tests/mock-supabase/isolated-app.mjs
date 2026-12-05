export const mockApp = `http://127.0.0.1:${Number(process.env.E2E_PORT ?? 48330)}`;
export const mockApi = `http://127.0.0.1:${Number(process.env.E2E_MOCK_PORT ?? 48329)}`;

export async function requireMockApp(target = mockApp) {
  if (new URL(target).origin !== mockApp) throw new Error("Use the configured synthetic Studio origin.");
  const response = await fetch(`${mockApp}/login`, { redirect: "error", signal: AbortSignal.timeout(5000) });
  const instance = response.headers.get("x-studio-synthetic-instance");
  const policy = response.headers.get("content-security-policy") ?? "";
  await response.body?.cancel();
  if (!response.ok || !instance || !policy.includes(mockApi)) {
    throw new Error("Start the verified local synthetic Studio runner before opening this journey.");
  }
}
