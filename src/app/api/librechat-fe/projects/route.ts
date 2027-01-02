import { NextResponse } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { projectInput } from "@/features/projects/schemas";

export async function GET() {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = await supabaseServer();
  const [{ data, error }, { data: convoRows }] = await Promise.all([
    supabase
      .from("projects")
      .select("id, name, description, status, typology, location, submission_date, updated_at, created_at")
      .neq("status", "archived")
      .order("updated_at", { ascending: false })
      .limit(100),
    supabase
      .from("conversations")
      .select("project_id, updated_at")
      .eq("archived", false)
      .not("project_id", "is", null),
  ]);

  if (error) {
    return NextResponse.json({ error: "Failed to load projects" }, { status: 500 });
  }

  const countByProject = new Map<string, number>();
  const lastConvoByProject = new Map<string, string>();
  for (const row of convoRows ?? []) {
    const pid = row.project_id as string | null;
    if (!pid) continue;
    countByProject.set(pid, (countByProject.get(pid) ?? 0) + 1);
    const prev = lastConvoByProject.get(pid);
    if (!prev || (row.updated_at && row.updated_at > prev)) {
      lastConvoByProject.set(pid, row.updated_at as string);
    }
  }

  const formatted = (data ?? []).map((p) => ({
    ...p,
    _id: p.id,
    projectId: p.id,
    createdAt: p.created_at,
    updatedAt: p.updated_at,
    lastConversationAt: lastConvoByProject.get(p.id) ?? p.updated_at,
    conversationCount: countByProject.get(p.id) ?? 0,
  }));

  return NextResponse.json({ projects: formatted, data: formatted });
}

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const raw = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const normalized = {
    name: typeof raw.name === "string" ? raw.name : "",
    description: typeof raw.description === "string" ? raw.description : "",
    typology: typeof raw.typology === "string" ? raw.typology : "",
    location: typeof raw.location === "string" ? raw.location : "",
    semester: typeof raw.semester === "string" ? raw.semester : "",
    subject: typeof raw.subject === "string" ? raw.subject : "",
    concept: typeof raw.concept === "string" ? raw.concept : "",
    site_area_m2: typeof raw.site_area_m2 === "string" ? raw.site_area_m2 : "",
    start_date: typeof raw.start_date === "string" ? raw.start_date : "",
    submission_date: typeof raw.submission_date === "string" ? raw.submission_date : "",
    status: typeof raw.status === "string" ? raw.status : "active",
    custom_properties: Array.isArray(raw.custom_properties) ? raw.custom_properties : [],
  };

  const parsed = projectInput.safeParse(normalized);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid project data" },
      { status: 400 },
    );
  }

  const row = { ...parsed.data };
  delete row.starterStages;
  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from("projects")
    .insert(row)
    .select("id, name, description, status, typology, location, submission_date, updated_at, created_at")
    .single();

  if (error || !data) {
    return NextResponse.json({ error: "Failed to create project" }, { status: 500 });
  }

  return NextResponse.json(
    {
      project: {
        ...data,
        _id: data.id,
        projectId: data.id,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
        lastConversationAt: data.updated_at,
        conversationCount: 0,
      },
    },
    { status: 201 },
  );
}
