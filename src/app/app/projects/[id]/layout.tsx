import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { getProject } from "@/features/projects/queries";
import { StatusBadge } from "@/features/projects/ui/bits";
import { ProjectTabs } from "@/features/projects/ui/tabs";
import { Button } from "@/components/ui/button";

export async function generateMetadata({ params }: LayoutProps<"/app/projects/[id]">) {
  const project = await getProject((await params).id);
  return { title: project?.name ?? "Project" };
}

export default async function ProjectLayout({ children, params }: LayoutProps<"/app/projects/[id]">) {
  const { id } = await params;
  const project = await getProject(id);
  if (!project) notFound();
  return (
    <div>
      <Link href="/app/projects" className="mb-3 inline-flex min-h-10 items-center gap-1 text-sm text-ink-muted hover:text-ink"><ChevronLeft className="size-4" />Projects</Link>
      <div className="flex flex-wrap items-center gap-3 pb-4">
        <h1 className="min-w-0 break-words font-display text-[28px] leading-tight tracking-[-0.01em] text-ink">{project.name}</h1>
        <StatusBadge status={project.status} />
        <Button asChild variant="secondary" size="sm" className="ms-auto"><Link href={`/app?project=${project.id}`}>Start project chat</Link></Button>
      </div>
      <ProjectTabs projectId={project.id} />
      <div className="pt-6">{children}</div>
    </div>
  );
}
