import Link from "next/link";
import { ArrowRight, BookOpen, ShieldCheck } from "lucide-react";
import { REFERENCE_BLUEPRINTS, SEMANTIC_BIM_RULES } from "@/lib/architecture/reference-index";

export default function ReferencesPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-8">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-line pb-4">
        <div>
          <p className="font-hand text-[19px] text-ink-muted">architectural knowledge</p>
          <h1 className="font-display text-[28px] font-medium tracking-[-0.02em] text-ink">
            Reference Intelligence &amp; BIM Principles
          </h1>
        </div>
        <Link
          href="/app"
          className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-[13px] font-medium text-accent-ink hover:opacity-90"
        >
          <span>Explore in chat</span>
          <ArrowRight className="size-3.5" />
        </Link>
      </header>

      <section className="mb-8">
        <h2 className="mb-3 flex items-center gap-2 font-display text-[20px] font-medium text-ink">
          <ShieldCheck className="size-5 text-accent" />
          <span>Semantic BIM Modelling Rules</span>
        </h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {SEMANTIC_BIM_RULES.map((rule) => (
            <div key={rule.id} className="rounded-2xl border border-line bg-raised p-4">
              <p className="text-[11px] font-medium tracking-wide text-ink-muted uppercase">{rule.ifcConcept}</p>
              <h3 className="mt-0.5 font-display text-[17px] font-medium text-ink">{rule.principle}</h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-ink-muted">{rule.guidance}</p>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-3 flex items-center gap-2 font-display text-[20px] font-medium text-ink">
          <BookOpen className="size-5 text-accent" />
          <span>Typological Reference Blueprints ({REFERENCE_BLUEPRINTS.length})</span>
        </h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {REFERENCE_BLUEPRINTS.map((bp) => (
            <article key={bp.id} className="rounded-2xl border border-line bg-raised p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-[17px] font-medium text-ink">{bp.typology}</h3>
                <span className="rounded-full bg-matcha/65 px-2.5 py-0.5 text-[11px] font-medium text-ink">
                  {bp.ifcClass}
                </span>
              </div>
              <p className="mt-1 text-[12px] text-ink-muted">{bp.circulationPattern}</p>
              <p className="mt-2 rounded-xl bg-surface/70 px-3 py-2 text-[12px] text-ink">
                <strong className="font-medium">Structure:</strong> {bp.structuralStrategy}
              </p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
