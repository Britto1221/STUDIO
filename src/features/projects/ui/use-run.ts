"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import type { Result } from "../helpers";

/** Runs a server action in a transition; success toast optional, errors go to onError or a toast. */
export function useRun() {
  const [pending, start] = useTransition();
  function run<T extends object>(
    fn: () => Promise<Result<T>>,
    o: { ok?: string; onOk?: (r: { ok: true } & T) => void; onError?: (message: string) => void } = {},
  ) {
    start(async () => {
      try {
        const r = await fn();
        if (r.ok) {
          if (o.ok) toast.success(o.ok);
          o.onOk?.(r);
        } else (o.onError ?? toast.error)(r.error);
      } catch {
        (o.onError ?? toast.error)("Something went wrong. Check your connection and try again.");
      }
    });
  }
  return { pending, run };
}
