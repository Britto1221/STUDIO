import Link from "next/link";
import { Folder, Layers, MessageCircle, Search } from "lucide-react";
import { requireUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q = "" } = await searchParams;
  const query = q.trim();
  const { supabase } = await requireUser();

  const [convRes, projRes, artRes] = await Promise.all([
    query
      ? supabase.from("conversations").select("id, title").ilike("title", `%${query}%`).limit(10)
      : supabase.from("conversations").select("id, title").order("updated_at", { ascending: false }).limit(5),
    query
      ? supabase.from("projects").select("id, name").ilike("name", `%${query}%`).limit(10)
      : supabase.from("projects").select("id, name").order("updated_at", { ascending: false }).limit(5),
    query
      ? supabase.from("artifacts").select("id, title, kind").ilike("title", `%${query}%`).limit(10)
      : supabase.from("artifacts").select("id, title, kind").order("updated_at", { ascending: false }).limit(5),
  ]);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6 sm:px-8">
      <h1 className="text-2xl font-semibold tracking-tight">Search</h1>

      <form method="GET" action="/app/search" className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          name="q"
          defaultValue={query}
          placeholder="Search conversations, projects, and artifacts"
          className="w-full rounded-full border border-border bg-card py-2.5 pl-10 pr-4 text-sm outline-none focus:border-foreground/40"
        />
      </form>

      <div className="flex flex-col gap-4">
        <section className="flex flex-col gap-2">
          <h2 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Conversations</h2>
          {(convRes.data ?? []).map((c) => (
            <Link key={c.id} href={`/app?c=${c.id}`} className="flex items-center gap-2.5 rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm hover:bg-accent">
              <MessageCircle className="h-4 w-4 text-muted-foreground" />
              <span className="truncate">{c.title || "Untitled conversation"}</span>
            </Link>
          ))}
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Projects</h2>
          {(projRes.data ?? []).map((p) => (
            <Link key={p.id} href={`/app/projects/${p.id}`} className="flex items-center gap-2.5 rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm hover:bg-accent">
              <Folder className="h-4 w-4 text-muted-foreground" />
              <span className="truncate">{p.name}</span>
            </Link>
          ))}
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Artifacts</h2>
          {(artRes.data ?? []).map((a) => (
            <Link key={a.id} href={`/app/artifacts/${a.id}`} className="flex items-center gap-2.5 rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm hover:bg-accent">
              <Layers className="h-4 w-4 text-muted-foreground" />
              <span className="truncate">{a.title || "Untitled artifact"}</span>
              <span className="ml-auto text-xs text-muted-foreground">{a.kind}</span>
            </Link>
          ))}
        </section>
      </div>
    </div>
  );
}
