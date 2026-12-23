import Link from "next/link";

/**
 * Sign-in layout. The left panel is a measured section through a dog-legged stair,
 * drawn the way a student would on an A2 sheet: the one illustrative moment in the app.
 */
export function AuthFrame({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh md:grid-cols-[1.1fr_1fr]">
      <div className="drafting-grid relative hidden overflow-hidden border-r border-line bg-surface md:block">
        <svg viewBox="0 0 480 560" className="absolute inset-0 m-auto h-[78%] w-auto text-ink" fill="none" aria-hidden>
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
        <div className="absolute bottom-8 left-8 max-w-xs text-sm text-ink-muted">
          <p className="font-display text-2xl leading-snug text-ink">Studio</p>
          <p className="mt-1">Measure, organise and prepare every sheet of the studio year.</p>
        </div>
      </div>
      <div className="flex flex-col items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <h1 className="font-display text-[30px] leading-tight tracking-[-0.01em]">{title}</h1>
          <p className="mb-8 mt-1.5 text-sm text-ink-muted">{subtitle}</p>
          {children}
          <footer className="mt-8 flex flex-wrap gap-4 border-t border-line/70 pt-4 text-xs text-ink-muted">
            <Link href="/about" className="hover:text-ink hover:underline">About &amp; licenses</Link>
            <Link href="/privacy" className="hover:text-ink hover:underline">Privacy</Link>
            <Link href="/terms" className="hover:text-ink hover:underline">Terms</Link>
          </footer>
        </div>
      </div>
    </div>
  );
}
