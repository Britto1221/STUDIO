"use client";

import { useMemo } from "react";
import { Box, Calculator, Layers, Palette, ShieldCheck } from "lucide-react";
import { StudioMascot } from "./mascot";

const GREETINGS = [
  "What are we drafting today?",
  "Ready on the drawing board.",
  "Sketch an idea, or check the numbers.",
  "Let's shape something spatial together.",
];

const SUGGESTIONS = [
  {
    label: "Build courtyard pavilion 3D",
    prompt: "Design a single-storey courtyard gallery pavilion with perimeter colonnade",
    icon: Box,
    tone: "bg-matcha/70 border-line hover:bg-matcha",
  },
  {
    label: "Size a staircase",
    prompt: "Calculate staircase for floor height 3200 mm and tread 280 mm",
    icon: Calculator,
    tone: "bg-butter/70 border-line hover:bg-butter",
  },
  {
    label: "Warm material palette",
    prompt: "Create an architectural limewash and sandstone colour palette",
    icon: Palette,
    tone: "bg-strawberry/70 border-line hover:bg-strawberry",
  },
  {
    label: "FAR & coverage check",
    prompt: "Check site coverage for site 1200, footprint 420, total floor area 1440",
    icon: Layers,
    tone: "bg-cloud/70 border-line hover:bg-cloud",
  },
  {
    label: "BIM & typology guide",
    prompt: "Show IFC spatial hierarchy and precedent references for a civic museum",
    icon: ShieldCheck,
    tone: "bg-lavender/70 border-line hover:bg-lavender",
  },
] as const;

export function WelcomeScreen({
  userName,
  onPickPrompt,
}: {
  userName?: string | null;
  onPickPrompt: (prompt: string) => void;
}) {
  const greeting = useMemo(() => {
    const seed = userName ? userName.charCodeAt(0) : new Date().getHours();
    return GREETINGS[seed % GREETINGS.length];
  }, [userName]);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-4 py-8 text-center">
      <div className="rise-in flex flex-col items-center">
        <StudioMascot state="greeting" size="lg" className="mb-3" />
        <p className="font-hand text-[20px] leading-none text-ink-muted">
          {userName ? `studio notes · ${userName}` : "studio sketchbook"}
        </p>
        <h1 className="mt-2 font-display text-[28px] font-medium tracking-[-0.02em] text-ink md:text-[34px]">
          {greeting}
        </h1>
        <p className="mt-2 max-w-md text-[14px] leading-relaxed text-ink-muted">
          Compose 3D massing, inspect stairs or site ratios, lock reference walls, and organise your architectural briefs in one conversation.
        </p>
      </div>

      <div className="mt-7 flex w-full max-w-xl flex-wrap items-center justify-center gap-2">
        {SUGGESTIONS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => onPickPrompt(item.prompt)}
              className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-3.5 py-2 text-[13px] font-medium text-ink transition-colors duration-150 ${item.tone}`}
            >
              <Icon className="size-3.5 shrink-0 opacity-80" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
