import { cn } from "@/lib/utils";

const tones = {
  neutral: "bg-surface text-ink-muted border-line",
  accent: "bg-accent-soft text-accent border-transparent",
  clay: "bg-clay-soft text-clay border-transparent",
  warn: "bg-warn-soft text-warn border-transparent",
  outline: "bg-transparent text-ink-muted border-line",
} as const;

export function Badge({ tone = "neutral", className, ...props }: React.ComponentProps<"span"> & { tone?: keyof typeof tones }) {
  return (
    <span
      className={cn("inline-flex h-5 items-center gap-1 rounded-sm border px-1.5 text-[11px] font-medium leading-none", tones[tone], className)}
      {...props}
    />
  );
}

/** Page title row. Titles are sized for working screens, not landing pages. */
export function PageHeader({ eyebrow, title, description, actions, className }: {
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-line/70 pb-5", className)}>
      <div className="min-w-0">
        {eyebrow ? (
          <p className="mb-1 text-xs font-medium text-ink-muted">{eyebrow}</p>
        ) : null}
        <h1 className="font-display text-balance text-[26px] leading-tight md:text-[30px] text-ink">{title}</h1>
        {description ? <p className="mt-1.5 max-w-[65ch] text-pretty text-sm text-ink-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Panel({ className, ...props }: React.ComponentProps<"section">) {
  return <section className={cn("rounded-xl border border-line bg-raised shadow-[var(--shadow-card)]", className)} {...props} />;
}

export function PanelHeader({ title, description, action, className }: { title: React.ReactNode; description?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-center justify-between gap-3 border-b border-line/80 px-5 py-3.5", className)}>
      <div className="min-w-0">
        <h2 className="text-sm font-semibold text-ink">{title}</h2>
        {description ? <p className="mt-0.5 text-xs text-ink-muted">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function EmptyState({ icon, title, body, action, className }: {
  icon?: React.ReactNode;
  title: string;
  body?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-start gap-2 px-5 py-8", className)}>
      {icon ? <div className="text-ink-faint [&_svg]:size-5">{icon}</div> : null}
      <p className="text-sm font-medium text-ink">{title}</p>
      {body ? <p className="max-w-[52ch] text-pretty text-sm text-ink-muted">{body}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      role="status"
      aria-label="Loading"
      className={cn("inline-block size-4 animate-spin rounded-full border-2 border-line border-t-accent", className)}
    />
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("rounded-md bg-surface", className)} />;
}

/** Inline notice for limitations, AI disclosures and errors. */
export function Notice({ tone = "neutral", title, children, className }: {
  tone?: "neutral" | "warn" | "danger" | "accent";
  title?: string;
  children: React.ReactNode;
  className?: string;
}) {
  const toneCls = {
    neutral: "border-line bg-surface text-ink-muted",
    warn: "border-warn/30 bg-warn-soft text-ink",
    danger: "border-danger/30 bg-clay-soft text-ink",
    accent: "border-accent/30 bg-accent-soft text-ink",
  }[tone];
  return (
    <div className={cn("rounded-md border px-3 py-2.5 text-sm", toneCls, className)} role={tone === "danger" ? "alert" : undefined}>
      {title ? <p className="font-medium text-ink">{title}</p> : null}
      <div className={cn(title && "mt-0.5", "leading-relaxed")}>{children}</div>
    </div>
  );
}

/** Linked cards answer the pointer: a 2px lift on hover, a slight press on tap. */
export const cardLift = "transition-[transform,border-color,box-shadow] duration-200 ease-[var(--ease-out)] hover:-translate-y-0.5 hover:border-line-strong hover:shadow-[0_6px_20px_-12px_rgb(0_0_0/0.25)] active:translate-y-0 active:scale-[0.99]";
/** Sentence-case label for the cells of a drawing title block. */
export const titleBlockLabel = "text-xs font-medium text-ink-faint";
