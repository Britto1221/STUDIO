import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/admin/auth";
import {
  PersonalityVersionConflictError,
  getPersonalityStateDurable,
  rollbackPersonalityVersionDurable,
  savePersonalityVersionDurable,
} from "@/lib/admin/personality-store";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;
  const state = await getPersonalityStateDurable(auth.supabase, auth.user.id);
  return NextResponse.json(state, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: Request) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  let body: { content?: string; note?: string; expectedVersion?: number };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  try {
    const state = await savePersonalityVersionDurable(auth.supabase, auth.user.id, {
      content: body.content ?? "",
      note: body.note,
      author: auth.user.email ?? auth.user.id,
      expectedVersion: typeof body.expectedVersion === "number" ? body.expectedVersion : undefined,
    });
    return NextResponse.json(state, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof PersonalityVersionConflictError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save personality prompt." },
      { status: 400 },
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  let body: { action?: string; versionId?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (body.action !== "rollback" || !body.versionId) {
    return NextResponse.json({ error: "Expected action='rollback' and versionId." }, { status: 400 });
  }

  try {
    const state = await rollbackPersonalityVersionDurable(auth.supabase, auth.user.id, {
      versionId: body.versionId,
      author: auth.user.email ?? auth.user.id,
    });
    return NextResponse.json(state, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to rollback personality version." },
      { status: 400 },
    );
  }
}
