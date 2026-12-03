import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-start justify-center gap-3 px-6">
      <h1 className="font-display text-[28px] leading-tight">Page not found</h1>
      <p className="text-sm text-ink-muted">There is nothing at this address.</p>
      <Button asChild variant="primary" className="mt-2"><Link href="/app">Go to Studio</Link></Button>
    </main>
  );
}
