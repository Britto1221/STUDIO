export type RpcErrorLike = { code?: string | null; message?: string | null } | null | undefined;

export function isTransientRpcFailure(error: RpcErrorLike): boolean {
  if (!error) return false;
  if (error.code) return false;
  return /fetch failed|ECONNRESET|EPIPE|socket|network|ETIMEDOUT|other side closed/i.test(error.message ?? "");
}

/** Retries an idempotent RPC once after a short delay when the HTTP transport drops before completion. */
export async function rpcWithTransientRetry<TData>(
  call: (retrying: boolean) => PromiseLike<{ data: TData; error: { code?: string | null; message?: string | null } | null }>,
): Promise<{ data: TData; error: { code?: string | null; message?: string | null } | null }> {
  const first = await call(false);
  if (!isTransientRpcFailure(first.error)) return first;
  await new Promise((r) => setTimeout(r, 25));
  return call(true);
}
