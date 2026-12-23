"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") console.error(error);
  }, [error]);
  return (
    <div className="mx-auto flex max-w-md flex-col items-start gap-3 py-16">
      <h1 className="font-display text-[28px] leading-tight">Something went wrong</h1>
      <p className="text-sm text-ink-muted">
        This page could not be loaded. Your work is saved. Try again, and if it keeps happening, go back to the Studio and reopen it.
      </p>
      <div className="mt-2 flex gap-2">
        <Button variant="primary" onClick={() => retry()}>Try again</Button>
        <Button asChild><Link href="/app">Back to Studio</Link></Button>
      </div>
    </div>
  );
}
