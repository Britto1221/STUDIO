import Link from "next/link";
import { Button } from "@/components/ui/button";
import { EmptyState, Panel } from "@/components/ui/misc";

export default function NotFound() {
  return (
    <Panel>
      <EmptyState title="Project not found" body="It may have been deleted, or the link is wrong." action={<Button asChild><Link href="/app/projects">Back to projects</Link></Button>} />
    </Panel>
  );
}
