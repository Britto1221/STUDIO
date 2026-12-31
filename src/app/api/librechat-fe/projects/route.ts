import { NextResponse } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { projectInput } from "@/features/projects/schemas";

export async function GET() {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from("projects")
    .select("id, name, description, status, typology, location, submission_date, updated_at, created_at")
    .neq("status", "archived")
    .order("updated_at", { ascending: false })
    .limit(100);

  if (error) {
    return NextResponse.json({ error: "Failed to load projects" }, { status: 500 });
  }

  return NextResponse.json({ projects: data ?? [], data: data ?? [] });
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

  return NextResponse.json({ project: data }, { status: 201 });
}
