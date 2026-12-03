"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, BrickWall, Grid2X2, Layers, MoveDiagonal, Ruler, Search, Sheet, Star, TriangleRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { EmptyState } from "@/components/ui/misc";
import { CALCULATORS, type CalculatorGroup } from "./registry";

const icons = { Scale: MoveDiagonal, Units: Ruler, "Area & volume": Grid2X2, Circulation: TriangleRight,
  "Site planning": Layers, "Sheets & print": Sheet, Materials: BrickWall };
const groups = Object.keys(icons) as CalculatorGroup[];

export function Catalogue({ favourites }: { favourites: string[] }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<CalculatorGroup | "all" | "favourites">("all");
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const results = CALCULATORS.filter((item) => {
    const searchable = [item.name, item.group, item.description, ...item.keywords].join(" ").toLowerCase();
    return (filter === "all" || (filter === "favourites" ? favourites.includes(item.slug) : item.group === filter))
      && terms.every((term) => searchable.includes(term));
  });
  return (
    <div className="space-y-6">
      <div className="sm:rounded-xl sm:border sm:border-line sm:bg-raised sm:p-4">
        <div className="relative max-w-xl">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-faint" />
          <Input aria-label="Search calculators" type="search" value={query} onChange={(event) => setQuery(event.target.value)}
            placeholder="Find a calculator, unit or material" className="pl-9" />
        </div>
        <div className="rail -mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0" aria-label="Calculator filters" role="group">
          {(["all", "favourites", ...groups] as const).map((group) => (
            <Button key={group} size="sm" className="shrink-0 rounded-full" variant={filter === group ? "primary" : "secondary"} aria-pressed={filter === group} onClick={() => setFilter(group)}>
              {group === "all" ? "All tools" : group === "favourites" ? <><Star aria-hidden /> Favourites</> : group}
            </Button>
          ))}
        </div>
      </div>
      {results.length === 0 ? <div className="rounded-lg border border-line bg-raised">
        <EmptyState title={filter === "favourites" && !query ? "No favourites yet" : "No calculators matched"}
          body={filter === "favourites" && !query ? "Open a calculator and select Favourite to pin it here." : "Try another search or clear the filter."}
          action={<Button size="sm" onClick={() => { setFilter("all"); setQuery(""); }}>Show all tools</Button>} />
      </div> : groups.map((group) => {
        const items = results.filter((item) => item.group === group);
        if (!items.length) return null;
        const Icon = icons[group];
        return <section key={group}>
          <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink"><Icon aria-hidden className="size-4 text-accent" /> {group}</h2>
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {items.map((item) => <li key={item.slug}>
              <Link className="group flex h-full min-h-[90px] justify-between gap-3 rounded-xl border border-line bg-raised p-4 transition-colors hover:border-line-strong hover:bg-surface"
                href={`/app/measure/${item.slug}`}>
                <div className="min-w-0">
                  <span className="text-sm font-semibold text-ink">{item.name}</span>
                  <p className="mt-1 text-sm leading-snug text-ink-muted">{item.description}</p>
                </div>
                <div className="flex shrink-0 items-start gap-2 text-ink-faint">
                  {favourites.includes(item.slug) ? <Star className="size-3.5 fill-current text-accent" aria-label="Favourite" /> : null}
                  <ArrowUpRight className="size-4 group-hover:text-accent" aria-hidden />
                </div>
              </Link>
            </li>)}
          </ul>
        </section>;
      })}
    </div>
  );
}
