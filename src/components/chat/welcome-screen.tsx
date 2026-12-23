"use client";

import { ArrowUpRight, Box, Palette, Ruler } from "lucide-react";
import { Mark } from "@/components/shell/mark";

const SUGGESTIONS = [
  {
    label: "Sketch a pavilion",
    prompt: "Design a single-storey courtyard gallery pavilion with perimeter colonnade",
    icon: Box,
    tone: "bg-matcha",
  },
  {
    label: "Size a staircase",
    prompt: "Calculate staircase for floor height 3200 mm and tread 280 mm",
    icon: Ruler,
    tone: "bg-butter",
  },
  {
    label: "Study a material palette",
    prompt: "Create an architectural limewash and sandstone colour palette",
    icon: Palette,
    tone: "bg-strawberry",
  },
] as const;

export function WelcomeScreen({ onPickPrompt }: { onPickPrompt: (prompt: string) => void }) {
  return (
    <section className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-7 sm:py-12" aria-labelledby="welcome-heading">
      <div className="max-w-xl">
        <span className="inline-flex size-12 items-center justify-center rounded-xl bg-matcha text-ink">
          <Mark className="size-7" />
        </span>
        <h1 id="welcome-heading" className="mt-5 font-display text-[clamp(1.875rem,4.6vw,3rem)] leading-[1.12] font-medium tracking-tight text-balance">
          What are we drafting today?
        </h1>
        <p className="mt-3 max-w-[43ch] text-[15px] leading-relaxed text-ink-muted sm:text-base">
          Start with a sketch, a dimension, or an idea for a space.
        </p>
      </div>
      <ul aria-label="Conversation starters" className="mt-7 max-w-xl divide-y divide-line border-y border-line sm:mt-9">
        {SUGGESTIONS.map(({ label, prompt, icon: Icon, tone }) => (
          <li key={label}>
            <button type="button" onClick={() => onPickPrompt(prompt)}
              className="group flex min-h-12 w-full items-center gap-3 px-1 py-2 text-left text-sm font-medium hover:bg-surface">
              <span className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${tone}`}>
                <Icon className="size-4" aria-hidden />
              </span>
              {label}
              <ArrowUpRight className="ml-auto size-4 shrink-0 text-ink-muted group-hover:text-ink" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
