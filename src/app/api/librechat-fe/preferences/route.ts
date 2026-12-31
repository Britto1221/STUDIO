import { NextResponse } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { UUID_RE } from "@/features/projects/helpers";
import {
  resolveEffectiveModelPreference,
  saveModelPreference,
  type ModelPreferenceScope,
} from "@/features/librechat-integration/model-preferences";

export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const conversationId = searchParams.get("conversationId");
  const projectId = searchParams.get("projectId");

  if (conversationId && !UUID_RE.test(conversationId)) {
    return NextResponse.json({ error: "Invalid conversationId" }, { status: 400 });
  }
  if (projectId && !UUID_RE.test(projectId)) {
    return NextResponse.json({ error: "Invalid projectId" }, { status: 400 });
  }

  const supabase = await supabaseServer();
  const resolved = await resolveEffectiveModelPreference(supabase, {
    conversationId,
    projectId,
  });
  return NextResponse.json(resolved);
}

async function upsertPreference(request: Request) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: {
    scope?: ModelPreferenceScope;
    projectId?: string;
    conversationId?: string;
    modelName?: string;
    reasoningEffort?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const scope = body.scope ?? "global";
  if (scope !== "global" && scope !== "workspace" && scope !== "conversation") {
    return NextResponse.json({ error: "Invalid preference scope" }, { status: 400 });
  }
  if (body.conversationId && !UUID_RE.test(body.conversationId)) {
    return NextResponse.json({ error: "Invalid conversationId" }, { status: 400 });
  }
  if (body.projectId && !UUID_RE.test(body.projectId)) {
    return NextResponse.json({ error: "Invalid projectId" }, { status: 400 });
  }
  if (!body.modelName) {
    return NextResponse.json({ error: "modelName is required" }, { status: 400 });
  }

  const supabase = await supabaseServer();
  const saved = await saveModelPreference(supabase, {
    scope,
    projectId: body.projectId,
    conversationId: body.conversationId,
    modelName: body.modelName,
    reasoningEffort: body.reasoningEffort,
  });

  if (!saved.ok) {
    return NextResponse.json({ error: saved.error }, { status: 400 });
  }

  return NextResponse.json(saved.preference);
}

export async function POST(request: Request) {
  return upsertPreference(request);
}

export async function PUT(request: Request) {
  return upsertPreference(request);
}
