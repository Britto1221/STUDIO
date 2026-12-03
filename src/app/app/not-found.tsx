import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function AppNotFound() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-start gap-3 py-16">
      <h1 className="font-display text-[28px] leading-tight">Not found</h1>
      <p className="text-sm text-ink-muted">
        That page, project or session does not exist, or it was deleted.
      </p>
      <Button asChild variant="primary" className="mt-2"><Link href="/app">Back to Studio</Link></Button>
    </div>
  );
}
