import Link from "next/link";
import { Mark } from "@/components/shell/mark";

/**
 * Sign-in layout. The left panel is a measured section through a dog-legged stair,
 * framed as an architectural drafting sheet with a tactile card on the right.
 */
export function AuthFrame({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-canvas md:grid-cols-[1.12fr_1fr]">
      <div className="drafting-grid relative hidden overflow-hidden border-r border-line bg-surface/80 md:flex md:flex-col md:justify-between md:p-8">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Mark className="size-5 text-ink" />
            <span className="font-display text-lg font-medium text-ink">Studio</span>
          </div>
          <span className="num rounded-sm border border-line bg-raised px-2 py-0.5 text-[11px] font-medium text-ink-muted">
            SHEET A-01 · 1:50
          </span>
        </div>

        <svg viewBox="0 0 480 560" className="mx-auto my-auto h-[68%] w-auto text-ink" fill="none" aria-hidden>
          <g stroke="currentColor" strokeOpacity="0.8" strokeWidth="1.2">
            <path d="M60 480H420M60 480V120M420 480V120M60 120H420" strokeOpacity="0.35" />
            {/* lower flight */}
            {Array.from({ length: 8 }, (_, i) => (
              <path key={`a${i}`} d={`M${100 + i * 26} ${480 - i * 18}v-18h26`} />
            ))}
            <path d="M308 336H380V318" />
            {/* upper flight, returning */}
            {Array.from({ length: 8 }, (_, i) => (
              <path key={`b${i}`} d={`M${308 - i * 26} ${318 - i * 18}v-18h-26`} strokeOpacity="0.55" />
            ))}
            <path d="M100 480 308 336M308 318 100 174" strokeOpacity="0.3" strokeDasharray="4 4" />
          </g>
          <g stroke="var(--clay)" strokeWidth="1" fill="var(--clay)" fontFamily="var(--font-ui)" fontSize="11">
            <path d="M440 480V336M436 480h8M436 336h8" fill="none" />
            <text x="448" y="412" stroke="none">1.44</text>
            <path d="M100 506H308M100 502v8M308 502v8" fill="none" />
            <text x="190" y="522" stroke="none">8 × 260</text>
          </g>
        </svg>

        <div className="max-w-sm border-t border-line pt-4">
          <p className="font-display text-balance text-xl leading-snug text-ink">
            Architectural intelligence, grounded in measured drawings.
          </p>
          <p className="mt-1 text-pretty text-xs text-ink-muted">
            Design, measure, inspect 3D assemblies, and prepare every sheet of the studio year.
          </p>
        </div>
      </div>

      <div className="flex flex-col items-center justify-center px-5 py-10 sm:px-8">
        <div className="w-full max-w-[400px] rounded-2xl border border-line bg-raised p-7 shadow-[var(--shadow-card)] sm:p-8">
          <div className="mb-6 flex items-center gap-2 md:hidden">
            <Mark className="size-5 text-ink" />
            <span className="font-display text-lg font-medium text-ink">Studio</span>
          </div>
          <h1 className="font-display text-balance text-[28px] leading-tight text-ink">{title}</h1>
          <p className="mb-7 mt-1.5 text-pretty text-sm text-ink-muted">{subtitle}</p>
          {children}
          <footer className="mt-7 flex flex-wrap gap-4 border-t border-line/70 pt-4 text-xs text-ink-muted">
            <Link href="/about" className="transition-colors hover:text-ink hover:underline">About &amp; licenses</Link>
            <Link href="/privacy" className="transition-colors hover:text-ink hover:underline">Privacy</Link>
            <Link href="/terms" className="transition-colors hover:text-ink hover:underline">Terms</Link>
          </footer>
        </div>
      </div>
    </div>
  );
}
