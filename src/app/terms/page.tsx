import type { Metadata } from "next";
import Link from "next/link";
import { Notice, PageHeader, Panel, PanelHeader } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Terms of Use" };

export default function TermsPage() {
  return (
    <main className="mx-auto min-h-dvh max-w-4xl bg-canvas px-4 py-10 text-ink sm:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 text-sm">
        <Link href="/app" className="font-medium text-accent hover:underline">Back to Studio</Link>
        <div className="flex flex-wrap gap-4 text-ink-muted">
          <Link href="/about" className="hover:text-ink hover:underline">About &amp; licenses</Link>
          <Link href="/privacy" className="hover:text-ink hover:underline">Privacy notice</Link>
        </div>
      </div>

      <PageHeader
        title="Terms of Use"
        description="Conditions governing invite-only use of Studio’s architectural design workspace."
      />

      <Notice tone="warn" title="Owner Review Required Before Publication" className="mb-6">
        These draft terms reflect the implemented product scope and must be reviewed by the product owner or legal counsel prior to general public release.
      </Notice>

      <div className="flex flex-col gap-5">
        <Panel>
          <PanelHeader title="1. Intended Academic & Design Use" />
          <div className="space-y-2 p-4 text-sm leading-relaxed text-ink-muted">
            <p>
              Studio is provided as an invite-only architectural study, planning, calculation, and conceptual 3D modelling workspace. Access is provisioned by administrator invitation only.
            </p>
          </div>
        </Panel>

        <Panel>
          <PanelHeader title="2. Professional Responsibility & Accuracy" />
          <div className="space-y-2 p-4 text-sm leading-relaxed text-ink-muted">
            <p>
              Calculators, spatial checklists, AI interpretations, 3D geometries, and exported sheets are early-stage design aids. Studio does not provide licensed architectural, structural, fire-safety, accessibility, or municipal code certification. Users must verify all dimensions, structural sizes, clearances, and statutory codes independently before construction or submission.
            </p>
          </div>
        </Panel>

        <Panel>
          <PanelHeader title="3. Intellectual Property & Generated Content" />
          <div className="space-y-2 p-4 text-sm leading-relaxed text-ink-muted">
            <p>
              You retain responsibility for ensuring you have rights to any architectural drawings, photographs, or project notes you upload. Subject to underlying open-source and upstream AI service terms, Studio does not claim ownership over your uploaded materials or project designs. Exclusivity or copyrightability of unedited AI-generated text or images may vary by jurisdiction and upstream provider terms.
            </p>
          </div>
        </Panel>

        <Panel>
          <PanelHeader title="4. Service Availability" />
          <div className="space-y-2 p-4 text-sm leading-relaxed text-ink-muted">
            <p>
              Upstream AI provider rate limits and quotas may throttle or temporarily pause AI-assisted features; manual projects, calculators, and deterministic exports remain available locally.
            </p>
          </div>
        </Panel>
      </div>
    </main>
  );
}
