import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { MEMORY_CATEGORIES } from "@/lib/memory/engine";
import { deleteMemory, editMemory } from "@/lib/memory/store";
import { UUID_RE } from "@/features/projects/helpers";

const updateSchema = z.object({
  content: z.string().trim().min(8).max(500),
  category: z.enum(MEMORY_CATEGORIES),
  importance: z.number().int().min(1).max(5),
  confidence: z.number().min(0).max(1),
});

type RouteContext = { params: Promise<{ memoryId: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { memoryId } = await context.params;
  if (!UUID_RE.test(memoryId)) return NextResponse.json({ error: "Invalid memory id." }, { status: 400 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid memory." }, { status: 400 });
  const ok = await editMemory(await supabaseServer(), memoryId, parsed.data);
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Could not update this memory." }, { status: 404 });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { memoryId } = await context.params;
  if (!UUID_RE.test(memoryId)) return NextResponse.json({ error: "Invalid memory id." }, { status: 400 });
  const ok = await deleteMemory(await supabaseServer(), memoryId);
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Could not delete this memory." }, { status: 404 });
}
