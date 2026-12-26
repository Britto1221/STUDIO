import { NextResponse } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { UUID_RE } from "@/features/projects/helpers";
import { listArtifacts } from "@/features/chat/store";

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { projectId } = await context.params;
  if (!UUID_RE.test(projectId)) {
    return NextResponse.json({ error: "Invalid projectId" }, { status: 400 });
  }

  const supabase = await supabaseServer();
  const [{ data: project }, { data: conversations }, artifacts] = await Promise.all([
    supabase
      .from("projects")
      .select("id, name, description, status, typology, location, submission_date, updated_at, created_at")
      .eq("id", projectId)
      .maybeSingle(),
    supabase
      .from("conversations")
      .select("id, title, model_id, updated_at, created_at")
      .eq("project_id", projectId)
      .eq("archived", false)
      .order("updated_at", { ascending: false })
      .limit(50),
    listArtifacts(supabase, { projectId, limit: 50 }),
  ]);

  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  return NextResponse.json({
    project,
    conversations: conversations ?? [],
    artifacts,
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { projectId } = await context.params;
  if (!UUID_RE.test(projectId)) {
    return NextResponse.json({ error: "Invalid projectId" }, { status: 400 });
  }

  let body: { name?: unknown; description?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const update: Record<string, unknown> = {};
  if (typeof body.name === "string") {
    const trimmed = body.name.trim();
    if (!trimmed) {
      return NextResponse.json({ error: "Project name cannot be empty" }, { status: 400 });
    }
    update.name = trimmed.slice(0, 160);
  }
  if (typeof body.description === "string") {
    update.description = body.description.trim() ? body.description.trim().slice(0, 4000) : null;
  }

  if (Object.keys(update).length === 0) {
    return NextResponse.json({ error: "No valid fields to update" }, { status: 400 });
  }

  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from("projects")
    .update(update)
    .eq("id", projectId)
    .select("id, name, description, status, typology, location, submission_date, updated_at, created_at")
    .maybeSingle();

  if (error || !data) {
    return NextResponse.json({ error: "Project not found or update failed" }, { status: 404 });
  }

  return NextResponse.json({ project: data });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { projectId } = await context.params;
  if (!UUID_RE.test(projectId)) {
    return NextResponse.json({ error: "Invalid projectId" }, { status: 400 });
  }

  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from("projects")
    .delete()
    .eq("id", projectId)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    return NextResponse.json({ error: "Project not found or delete failed" }, { status: 404 });
  }

  return NextResponse.json({ ok: true, id: data.id });
}
