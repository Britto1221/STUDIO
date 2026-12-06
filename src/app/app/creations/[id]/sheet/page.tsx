import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getArtifact, listArtifacts, saveArtifact } from "@/features/chat/store";
import { loadConfirmedDesignFacts } from "@/features/projects/specs";
import { SheetStudio } from "@/features/vision/sheets/sheet-studio";
import { requireUser } from "@/lib/supabase/server";
import { Geometry, SheetDraft } from "@/lib/vision/schemas";

export default async function ModelSheetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const { user, supabase } = await requireUser();
  const model = await getArtifact(supabase, id);
  const geometry = Geometry.safeParse(model?.payload.geometry ?? model?.payload);
  if (!model || model.kind !== "3d_model" || !geometry.success) notFound();

  const [[saved], facts] = await Promise.all([
    listArtifacts(supabase, { kind: "sheet", parentId: id, limit: 1 }),
    model.project_id ? loadConfirmedDesignFacts(supabase, model.project_id, user.id) : [],
  ]);
  const inherited = !saved && model.parent_id
    ? (await listArtifacts(supabase, { kind: "sheet", parentId: model.parent_id, limit: 1 }))[0]
    : undefined;
  const draft = SheetDraft.safeParse((saved ?? inherited)?.payload.draft);
  const sheetId = saved?.id ?? randomUUID();

  async function saveDraft(input: unknown): Promise<boolean> {
    "use server";
    const parsed = SheetDraft.safeParse(input);
    if (!parsed.success) return false;
    const { supabase } = await requireUser();
    const [source, existing] = await Promise.all([getArtifact(supabase, id), getArtifact(supabase, sheetId)]);
    if (source?.kind !== "3d_model" || (existing && (existing.kind !== "sheet" || existing.parent_id !== id))) return false;
    const savedSheet = await saveArtifact(supabase, {
      id: sheetId, kind: "sheet", parentId: source.id, conversationId: source.conversation_id, projectId: source.project_id,
      title: parsed.data.title?.trim() || source.title, summary: `Presentation from model revision ${source.version}`,
      payload: { draft: parsed.data },
    });
    return Boolean(savedSheet);
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8">
      <Link href={model.conversation_id ? `/app?c=${model.conversation_id}` : "/app/creations"} className="text-sm text-accent hover:underline">Back to source</Link>
      <h1 className="mt-2 font-display text-2xl">{model.title}</h1>
      <p className="text-sm text-ink-muted">Model revision {model.version}</p>
      <SheetStudio key={id} projectTitle={model.title} initialDraft={draft.success ? draft.data : undefined}
        geometry={geometry.data} confirmedFacts={facts} onSaveDraft={saveDraft} modelRevision={model.version}
        incompleteDraft={model.payload.architecturalStatus === "incomplete_draft"} />
    </div>
  );
}
