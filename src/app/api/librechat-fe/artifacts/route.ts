import { NextResponse } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { listArtifacts } from "@/features/chat/store";

type ArtifactKind = NonNullable<NonNullable<Parameters<typeof listArtifacts>[1]>["kind"]>;
import { UUID_RE } from "@/features/projects/helpers";

export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const projectId = searchParams.get("projectId") ?? undefined;
  const conversationId = searchParams.get("conversationId") ?? undefined;
  const rawKind = searchParams.get("kind");
  const validKinds: ArtifactKind[] = ["3d_model", "palette", "sheet", "document"];
  const kind = rawKind && (validKinds as string[]).includes(rawKind) ? (rawKind as ArtifactKind) : undefined;

  if (projectId && !UUID_RE.test(projectId)) {
    return NextResponse.json({ error: "Invalid projectId" }, { status: 400 });
  }
  if (conversationId && !UUID_RE.test(conversationId)) {
    return NextResponse.json({ error: "Invalid conversationId" }, { status: 400 });
  }

  const supabase = await supabaseServer();
  const artifacts = await listArtifacts(supabase, {
    projectId,
    conversationId,
    kind,
    limit: 60,
  });

  return NextResponse.json({ artifacts });
}
