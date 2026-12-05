"use client";

import { cn } from "@/lib/utils";

export type MascotState = "idle" | "greeting" | "thinking" | "constructing" | "success" | "error";

export function StudioMascot({
  state = "idle",
  size = "lg",
  className,
}: {
  state?: MascotState;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const dims = size === "sm" ? "size-9" : size === "md" ? "size-14" : "size-20";

  return (
    <div
      className={cn(
        "relative inline-flex items-center justify-center select-none",
        dims,
        state === "thinking" && "motion-safe:animate-pulse",
        className,
      )}
      aria-hidden="true"
    >
      <svg viewBox="0 0 96 96" className="size-full overflow-visible" fill="none">
        {/* Soft stationery shadow oval */}
        <ellipse cx="48" cy="84" rx="22" ry="5" fill="var(--line)" opacity="0.55" />

        {/* Architectural sketchbook sheet silhouette */}
        <g
          className={cn(
            "origin-center transition-transform duration-300 ease-[var(--ease-out)]",
            state === "greeting" && "motion-safe:-rotate-3",
            state === "constructing" && "motion-safe:scale-105",
            state === "error" && "motion-safe:rotate-2",
          )}
        >
          <rect
            x="21"
            y="18"
            width="54"
            height="58"
            rx="16"
            fill="var(--raised)"
            stroke="var(--ink)"
            strokeWidth="2.4"
          />
          {/* Top drafting spiral / tab accent */}
          <rect x="36" y="13" width="24" height="8" rx="4" fill="var(--butter)" stroke="var(--ink)" strokeWidth="2" />

          {/* Cheek blush */}
          <circle
            cx="32"
            cy="50"
            r="4.5"
            fill={state === "error" ? "var(--warn-soft)" : "var(--strawberry)"}
          />
          <circle
            cx="64"
            cy="50"
            r="4.5"
            fill={state === "error" ? "var(--warn-soft)" : "var(--strawberry)"}
          />

          {/* Expressive ink eyes */}
          {state === "success" ? (
            <>
              <path d="M34 42c2-3 5-3 7 0" stroke="var(--ink)" strokeWidth="2.4" strokeLinecap="round" />
              <path d="M55 42c2-3 5-3 7 0" stroke="var(--ink)" strokeWidth="2.4" strokeLinecap="round" />
            </>
          ) : state === "thinking" ? (
            <>
              <circle cx="38" cy="41" r="2.6" fill="var(--ink)" />
              <circle cx="58" cy="41" r="2.6" fill="var(--ink)" />
              {/* Tiny thinking bubble dot */}
              <circle cx="77" cy="20" r="3" fill="var(--lavender)" stroke="var(--ink)" strokeWidth="1.6" />
              <circle cx="84" cy="12" r="4.5" fill="var(--matcha)" stroke="var(--ink)" strokeWidth="1.6" />
            </>
          ) : state === "error" ? (
            <>
              <path d="M35 39l6 5m0-5l-6 5" stroke="var(--ink)" strokeWidth="2.2" strokeLinecap="round" />
              <path d="M55 39l6 5m0-5l-6 5" stroke="var(--ink)" strokeWidth="2.2" strokeLinecap="round" />
            </>
          ) : (
            <>
              <circle cx="38" cy="42" r="2.9" fill="var(--ink)" />
              <circle cx="58" cy="42" r="2.9" fill="var(--ink)" />
            </>
          )}

          {/* Mouth expression */}
          {state === "error" ? (
            <path d="M42 54c3-2.5 9-2.5 12 0" stroke="var(--ink)" strokeWidth="2.2" strokeLinecap="round" />
          ) : state === "thinking" ? (
            <line x1="44" y1="53" x2="52" y2="53" stroke="var(--ink)" strokeWidth="2.2" strokeLinecap="round" />
          ) : (
            <path d="M41 51c2.5 4.2 11.5 4.2 14 0" stroke="var(--ink)" strokeWidth="2.2" strokeLinecap="round" />
          )}

          {/* Tiny drafting set-square lapel / pen nib badge */}
          <path d="M48 61l5 7H43l5-7z" fill="var(--matcha)" stroke="var(--ink)" strokeWidth="1.8" strokeLinejoin="round" />
        </g>

        {/* Constructing pencil / cube spark */}
        {state === "constructing" && (
          <g>
            <path d="M77 32l6-6 4 4-6 6-5 1 1-5z" fill="var(--butter)" stroke="var(--ink)" strokeWidth="1.8" strokeLinejoin="round" />
          </g>
        )}
      </svg>
    </div>
  );
}
