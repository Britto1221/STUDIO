import { NextResponse } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { UUID_RE } from "@/features/projects/helpers";
import { filterRevisionsForArtifact } from "@/features/chat/revisions";

export async function GET(
  _request: Request,
  context: { params: Promise<{ artifactId: string }> },
) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { artifactId } = await context.params;
  if (!UUID_RE.test(artifactId)) {
    return NextResponse.json({ error: "Invalid artifactId" }, { status: 400 });
  }

  const supabase = await supabaseServer();
  const { data: artifact } = await supabase
    .from("artifacts")
    .select("id, title, kind, summary, version, payload, conversation_id, project_id, created_at, updated_at")
    .eq("id", artifactId)
    .maybeSingle();

  if (!artifact) {
    return NextResponse.json({ error: "Artifact not found" }, { status: 404 });
  }

  const { data: siblings } = artifact.conversation_id
    ? await supabase
        .from("artifacts")
        .select("id, title, created_at, payload")
        .eq("conversation_id", artifact.conversation_id)
        .eq("kind", artifact.kind)
        .order("created_at", { ascending: false })
        .limit(20)
    : { data: null };

  const revisions = filterRevisionsForArtifact(
    artifact.id,
    artifact.payload,
    (siblings ?? [{ id: artifact.id, title: artifact.title, created_at: artifact.created_at, payload: artifact.payload }]).map((r) => ({
      id: r.id,
      title: r.title,
      createdAt: r.created_at,
      payload: r.payload,
    })),
  );

  return NextResponse.json({ artifact, revisions });
}
