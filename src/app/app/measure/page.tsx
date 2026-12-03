import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, Notice, PageHeader, Panel, PanelHeader } from "@/components/ui/misc";
import { Catalogue } from "@/features/calculators/catalogue";
import { calculatorBySlug } from "@/features/calculators/registry";
import { requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Measure" };

const PAGE_SIZE = 20;

export default async function MeasurePage({ searchParams }: { searchParams: Promise<{ history?: string | string[] }> }) {
  const { user, supabase } = await requireUser();
  const historyPage = (await searchParams).history;
  const page = typeof historyPage === "string" && /^[1-9]\d{0,5}$/.test(historyPage) ? Number(historyPage) : 1;
  const start = (page - 1) * PAGE_SIZE;
  const [favourites, history] = await Promise.all([
    supabase.from("calculator_favourites").select("calculator").eq("user_id", user.id),
    supabase.from("calculator_entries").select("id, calculator, label, summary, created_at, project_id")
      .eq("user_id", user.id).order("created_at", { ascending: false }).order("id", { ascending: false }).range(start, start + PAGE_SIZE),
  ]);
  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader title="Measure" description="Architectural calculators for drawings, site planning and material estimates." actions={
        <Button asChild size="sm" variant="ghost"><Link href="#history"><History aria-hidden /> History</Link></Button>
      } />
      {favourites.error ? <Notice tone="danger" className="mb-4">Favourites could not be loaded. Calculators are available.</Notice> : null}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 2xl:grid-cols-[minmax(0,1fr)_315px]">
        <Catalogue favourites={(favourites.data ?? []).map(({ calculator }) => calculator)} />
        <Panel id="history">
          <PanelHeader title={<span className="flex items-center gap-2"><History aria-hidden className="size-4 text-ink-faint" /> Calculation history</span>} />
          {history.error ? <Notice tone="danger" className="m-3">History could not be loaded. Refresh to try again.</Notice>
            : history.data?.length ? <ul className="divide-y divide-line max-h-[36rem] overflow-y-auto">
              {history.data.slice(0, PAGE_SIZE).map((entry) => {
                const calculator = calculatorBySlug(entry.calculator);
                const title = entry.label || calculator?.name || entry.calculator;
                const content = <><div className="min-w-0"><p className="text-sm font-medium">{title}</p>
                  <p className="mt-1 break-words text-xs text-ink-muted">{entry.summary}</p>
                  <time className="mt-1 block text-xs text-ink-faint" dateTime={entry.created_at}>{entry.created_at.slice(0, 10)}</time></div>
                </>;
                return <li key={entry.id}>{calculator ? <Link className="flex items-start justify-between gap-2 p-4 hover:bg-surface"
                  href={`/app/measure/${calculator.slug}?entry=${entry.id}`}>{content}<ArrowUpRight aria-hidden className="size-4 shrink-0 text-ink-faint" /></Link>
                  : <div className="p-4">{content}</div>}</li>;
              })}
            </ul> : <EmptyState title={page === 1 ? "No saved calculations" : "No calculations on this page"} body={page === 1 ? "Save a result from any calculator to reopen it here." : undefined} />}
          {page > 1 || (history.data?.length ?? 0) > PAGE_SIZE ? <nav className="flex justify-between gap-2 border-t border-line px-3 py-2" aria-label="Calculation history pages">
            {page > 1 ? <Button asChild size="sm" variant="ghost"><Link href={`?history=${page - 1}#history`}>Newer</Link></Button> : <span />}
            {(history.data?.length ?? 0) > PAGE_SIZE ? <Button asChild size="sm" variant="ghost"><Link href={`?history=${page + 1}#history`}>Older</Link></Button> : null}
          </nav> : null}
        </Panel>
      </div>
    </div>
  );
}
