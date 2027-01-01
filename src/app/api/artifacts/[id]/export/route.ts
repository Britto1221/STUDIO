import { NextResponse } from "next/server";
import { AiArchitecturalSpec } from "@/lib/3d-engine/ai-architect";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { UUID_RE } from "@/features/projects/helpers";
import { exportUniversalArchSpecGlb } from "@/lib/universal-architecture/glb-exporter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Authenticated, RLS-protected binary GLB export endpoint for persisted 3D artifacts.
 * Reuses `exportSceneGlb()` from `src/features/vision/export/model.ts` via
 * `exportUniversalArchSpecGlb()`.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Invalid artifact ID" }, { status: 400 });
  }

  const supabase = await supabaseServer();
  const { data: artifact, error } = await supabase
    .from("artifacts")
    .select("id, title, kind, version, payload")
    .eq("id", id)
    .maybeSingle();

  if (error || !artifact) {
    return NextResponse.json({ error: "Artifact not found" }, { status: 404 });
  }

  const payload = artifact.payload as { archSpec?: unknown } | null;
  const parsed = payload?.archSpec ? AiArchitecturalSpec.safeParse(payload.archSpec) : null;
  if (!parsed?.success) {
    return NextResponse.json(
      { error: "Artifact does not contain an exportable Universal Architecture specification." },
      { status: 422 },
    );
  }

  const blob = await exportUniversalArchSpecGlb(parsed.data);
  const buffer = Buffer.from(await blob.arrayBuffer());
  const safeSlug = (artifact.title || "studio-model")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || "studio-model";
  const filename = `${safeSlug}-v${artifact.version ?? 1}.glb`;

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": "model/gltf-binary",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Content-Length": String(buffer.byteLength),
      "X-Studio-Artifact-Id": artifact.id,
      "X-Studio-Artifact-Version": String(artifact.version ?? 1),
      "Cache-Control": "private, no-store",
    },
  });
}
