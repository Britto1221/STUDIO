import Link from "next/link";
import { ArrowRight, BookOpen, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/misc";
import { REFERENCE_BLUEPRINTS, SEMANTIC_BIM_RULES } from "@/lib/architecture/reference-index";

export default function ReferencesPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="References"
        description="Semantic BIM modelling rules and typological spatial reference blueprints used across Studio."
        actions={
          <Button asChild size="sm" variant="primary">
            <Link href="/app">
              <span>Explore in chat</span>
              <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </Button>
        }
      />

      <section className="mb-8">
        <h2 className="mb-3 flex items-center gap-2 font-display text-[20px] font-medium text-ink">
          <ShieldCheck className="size-5 text-accent" aria-hidden />
          <span>Semantic BIM Modelling Rules</span>
        </h2>
        <div className="grid grid-cols-1 gap-x-6 border-t border-line lg:grid-cols-2">
          {SEMANTIC_BIM_RULES.map((rule) => (
            <div key={rule.id} className="border-b border-line py-4">
              <p className="text-[11px] font-medium tracking-wide text-ink-muted uppercase">{rule.ifcConcept}</p>
              <h3 className="mt-0.5 font-display text-[17px] font-medium text-ink">{rule.principle}</h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-ink-muted">{rule.guidance}</p>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-3 flex items-center gap-2 font-display text-[20px] font-medium text-ink">
          <BookOpen className="size-5 text-accent" aria-hidden />
          <span>Typological Reference Blueprints ({REFERENCE_BLUEPRINTS.length})</span>
        </h2>
        <div className="grid grid-cols-1 gap-x-6 border-t border-line lg:grid-cols-2">
          {REFERENCE_BLUEPRINTS.map((bp) => (
            <article key={bp.id} className="min-w-0 border-b border-line py-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-[17px] font-medium text-ink">{bp.typology}</h3>
                <span className="rounded-full bg-matcha px-2.5 py-0.5 text-[11px] font-medium text-ink">
                  {bp.ifcClass}
                </span>
              </div>
              <p className="mt-1 text-[12px] text-ink-muted">{bp.circulationPattern}</p>
              <p className="mt-2 rounded-lg bg-surface/70 px-3 py-2 text-[12px] text-ink">
                <strong className="font-medium">Structure:</strong> {bp.structuralStrategy}
              </p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
