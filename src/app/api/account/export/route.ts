import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { listAllObjects } from "@/lib/storage";

export const dynamic = "force-dynamic";

// Every user-owned table and a stable ordering so paging (PostgREST caps responses at 1000 rows) is exact.
const TABLES: [table: string, order: string[]][] = [
  ["projects", ["created_at", "id"]],
  ["project_tasks", ["created_at", "id"]],
  ["project_milestones", ["created_at", "id"]],
  ["project_files", ["created_at", "id"]],
  ["project_notes", ["created_at", "id"]],
  ["project_note_revisions", ["created_at", "id"]],
  ["project_feedback", ["created_at", "id"]],
  ["project_specs", ["created_at", "id"]],
  ["project_model_revisions", ["created_at", "id"]],
  ["calculator_entries", ["created_at", "id"]],
  ["calculator_favourites", ["created_at", "calculator"]],
  ["vision_sessions", ["created_at", "id"]],
  ["vision_assets", ["created_at", "id"]],
  ["vision_prompt_versions", ["created_at", "id"]],
  ["vision_verifications", ["created_at", "id"]],
  ["conversations", ["created_at", "id"]],
  ["chat_messages", ["created_at", "id"]],
  ["artifacts", ["created_at", "id"]],
  ["ai_requests", ["created_at", "id"]],
];
const PAGE = 1000;

export async function GET() {
  const user = await currentUser();
  const noStore = { "Cache-Control": "no-store" };
  if (!user) return Response.json({ error: "Not signed in." }, { status: 401, headers: noStore });

  const sb = await supabaseServer();
  try {
    const profile = await sb.from("profiles").select("*").eq("id", user.id).maybeSingle();
    if (profile.error) throw profile.error;
    const ownerId = user.id;
    const header = {
      exportedAt: new Date().toISOString(),
      userId: ownerId,
      email: user.email,
      profile: profile.data,
      storageObjects: await listAllObjects(sb, ownerId),
      note: "Files are listed by storage path. Vision session prompts and private source files remain in their app records.",
    };

    // Stream whole records without buffering an export larger than Vercel's fixed-response limit.
    async function* exportRecords() {
      yield JSON.stringify(header).slice(0, -1);
      for (const [table, order] of TABLES) {
        yield `,\n${JSON.stringify(table)}:[`;
        for (let from = 0; ; from += PAGE) {
          let q = sb.from(table).select("*").eq("user_id", ownerId);
          for (const col of order) q = q.order(col);
          const { data: rows, error } = await q.range(from, from + PAGE - 1);
          if (error) throw new Error("Could not read the account export.");
          if (rows.length) yield (from ? "," : "") + JSON.stringify(rows).slice(1, -1);
          if (rows.length < PAGE) break;
        }
        yield "]";
      }
      yield "\n}";
    }
    const records = exportRecords();
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        const { done, value } = await records.next();
        if (done) controller.close();
        else controller.enqueue(encoder.encode(value));
      },
      async cancel() { await records.return(undefined); },
    });
    return new Response(body, {
      headers: {
        ...noStore,
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="studio-export-${new Date().toISOString().slice(0, 10)}.json"`,
      },
    });
  } catch {
    return Response.json({ error: "Export failed. Try again." }, { status: 500, headers: noStore });
  }
}
