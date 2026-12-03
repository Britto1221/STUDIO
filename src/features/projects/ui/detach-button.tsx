"use client";

import { Button } from "@/components/ui/button";
import { detachCalculator } from "../actions";
import { useRun } from "./use-run";

export function DetachButton({ entryId, projectId }: { entryId: string; projectId: string }) {
  const { pending, run } = useRun();
  return <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => detachCalculator(entryId, projectId), { ok: "Detached from project" })}>Detach</Button>;
}
