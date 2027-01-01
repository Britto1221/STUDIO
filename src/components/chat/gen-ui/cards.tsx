"use client";

import { useState } from "react";
import Link from "next/link";
import { Box, Check, Copy, Maximize2, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import type { Artifact3dBlock, ArtifactMonumentBlock, CalculatorBlock, ChecklistBlock, ComparisonBlock, DocumentBlock, ErrorRecoveryBlock, GenUiBlock, GeometryProtectionBlock, MaterialBoardBlock, PaletteBlock, TableBlock, ArtifactSheetBlock } from "@/lib/chat/schema";
import { runCalculatorBlock } from "@/lib/chat/calc-runner";
import { cn } from "@/lib/utils";

function CardFrame({
  title,
  subtitle,
  badge,
  tone = "bg-raised",
  children,
}: {
  title: string;
  subtitle?: string;
  badge?: string;
  tone?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("my-2 rounded-2xl border border-line p-4 shadow-[0_1px_2px_rgba(53,50,46,0.04)]", tone)}>
      <header className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-display text-[17px] font-medium leading-snug text-ink">{title}</h3>
          {subtitle ? <p className="mt-0.5 text-[12px] text-ink-muted">{subtitle}</p> : null}
        </div>
        {badge ? (
          <span className="shrink-0 rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] font-medium text-ink-muted">
            {badge}
          </span>
        ) : null}
      </header>
      {children}
    </section>
  );
}

export function InteractiveCalculatorCard({ block }: { block: CalculatorBlock }) {
  const [inputs, setInputs] = useState<Record<string, unknown>>(block.inputs);
  const [live, setLive] = useState<CalculatorBlock>(block);

  function updateField(key: string, raw: string, kind: "number" | "select") {
    const nextVal = kind === "number" ? (raw === "" ? "" : Number(raw)) : raw;
    const nextInputs = { ...inputs, [key]: nextVal };
    setInputs(nextInputs);
    const updated = runCalculatorBlock(block.slug, nextInputs, block.id);
    if (updated) setLive(updated);
  }

  return (
    <CardFrame title={live.title} subtitle={live.subtitle} badge="Measure" tone="bg-raised">
      {live.fields.length > 0 ? (
        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {live.fields.map((field) => (
            <label key={field.key} className="flex flex-col gap-1 text-[11px] font-medium text-ink-muted">
              <span>
                {field.label}
                {field.unit ? ` (${field.unit})` : ""}
              </span>
              {field.type === "select" && field.options ? (
                <select
                  value={String(inputs[field.key] ?? "")}
                  onChange={(e) => updateField(field.key, e.target.value, "select")}
                  className="h-9 rounded-lg border border-line bg-canvas px-2 text-[13px] text-ink"
                >
                  {field.options.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="number"
                  step={field.step ?? "any"}
                  min={field.min}
                  value={inputs[field.key] === undefined ? "" : String(inputs[field.key])}
                  onChange={(e) => updateField(field.key, e.target.value, "number")}
                  className="h-9 rounded-lg border border-line bg-canvas px-2.5 text-[13px] text-ink num"
                />
              )}
            </label>
          ))}
        </div>
      ) : null}

      {live.outcome.ok ? (
        <div className="space-y-2.5">
          <div className="rounded-xl bg-butter/55 px-3 py-2 text-[13px] font-medium text-ink">
            {live.outcome.summary}
          </div>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {live.outcome.values.slice(0, 6).map((v) => (
              <div key={v.label} className="rounded-xl border border-line/80 bg-surface/65 px-2.5 py-2">
                <dt className="text-[11px] text-ink-muted">{v.label}</dt>
                <dd className="mt-0.5 text-[14px] font-semibold text-ink num">
                  {v.value}
                  {v.unit ? <span className="ml-1 text-[12px] font-normal text-ink-muted">{v.unit}</span> : null}
                </dd>
              </div>
            ))}
          </dl>
          {live.outcome.diagram ? (
            <div
              className="overflow-hidden rounded-xl border border-line/80 bg-canvas p-2 [&>svg]:h-auto [&>svg]:w-full"
              dangerouslySetInnerHTML={{ __html: live.outcome.diagram }}
            />
          ) : null}
          {live.outcome.warnings.length ? (
            <p className="text-[11px] leading-relaxed text-ink-muted">{live.outcome.warnings[0]}</p>
          ) : null}
        </div>
      ) : (
        <div className="rounded-xl border border-danger/30 bg-clay-soft/60 px-3 py-2 text-[13px] text-danger">
          {live.outcome.error}
        </div>
      )}
    </CardFrame>
  );
}

function PaletteCard({ block }: { block: PaletteBlock }) {
  const [copiedHex, setCopiedHex] = useState<string | null>(null);

  function copyHex(hex: string) {
    navigator.clipboard?.writeText(hex).catch(() => {});
    setCopiedHex(hex);
    setTimeout(() => setCopiedHex((cur) => (cur === hex ? null : cur)), 1400);
  }

  return (
    <CardFrame title={block.title} subtitle={block.subtitle} badge="Palette">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {block.swatches.map((s) => (
          <button
            key={s.name}
            type="button"
            onClick={() => copyHex(s.hex)}
            className="flex items-center gap-3 rounded-xl border border-line bg-surface/60 p-2.5 text-left transition-colors hover:bg-surface"
          >
            <span
              className="size-10 shrink-0 rounded-lg border border-black/10 shadow-inner"
              style={{ backgroundColor: s.hex }}
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium text-ink">{s.name}</span>
              <span className="block truncate text-[11px] text-ink-muted">
                {[s.material, s.finish, s.role].filter(Boolean).join(" · ")}
              </span>
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-raised px-2 py-1 font-mono text-[11px] text-ink-muted">
              {copiedHex === s.hex ? <Check className="size-3 text-accent" /> : <Copy className="size-3" />}
              {s.hex}
            </span>
          </button>
        ))}
      </div>
    </CardFrame>
  );
}

function MaterialBoardCard({ block }: { block: MaterialBoardBlock }) {
  return (
    <CardFrame title={block.title} badge="Material Board">
      <div className="divide-y divide-line/80 rounded-xl border border-line/80 bg-canvas">
        {block.zones.map((z) => (
          <div key={z.zone} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
            <div>
              <p className="text-[13px] font-medium text-ink">{z.zone}</p>
              <p className="text-[12px] text-ink-muted">
                {z.material} · {z.finish}
              </p>
            </div>
            <span
              className={cn(
                "rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize",
                z.provenance === "confirmed" ? "bg-matcha text-ink" : "bg-butter/75 text-ink",
              )}
            >
              {z.provenance}
            </span>
          </div>
        ))}
      </div>
    </CardFrame>
  );
}

function ComparisonCard({ block }: { block: ComparisonBlock }) {
  return (
    <CardFrame title={block.title} badge="Comparison">
      <div className="overflow-x-auto rounded-xl border border-line/80 bg-canvas">
        <table className="w-full border-collapse text-left text-[12px]">
          <thead>
            <tr className="border-b border-line bg-surface/70">
              <th className="px-3 py-2 font-medium text-ink-muted">Aspect</th>
              {block.columns.map((c) => (
                <th key={c} className="px-3 py-2 font-semibold text-ink">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line/70">
            {block.rows.map((row) => (
              <tr key={row.aspect}>
                <td className="px-3 py-2 font-medium text-ink-muted">{row.aspect}</td>
                {row.values.map((v, i) => (
                  <td key={i} className="px-3 py-2 text-ink">
                    {v}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {block.recommendation ? (
        <p className="mt-2.5 rounded-xl bg-matcha/50 px-3 py-2 text-[12px] leading-relaxed text-ink">
          {block.recommendation}
        </p>
      ) : null}
    </CardFrame>
  );
}

function ProtectionCard({ block }: { block: GeometryProtectionBlock }) {
  return (
    <CardFrame
      title={block.title}
      subtitle={`${block.preservedCount} confirmed or observed element${block.preservedCount === 1 ? "" : "s"} locked`}
      badge="Protected"
    >
      <div className="space-y-2">
        {block.lockedItems.map((item, idx) => (
          <div
            key={`${item.label}-${idx}`}
            className="flex items-start gap-2.5 rounded-xl border border-line/80 bg-canvas px-3 py-2"
          >
            {item.severity === "locked" ? (
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-accent" />
            ) : (
              <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warn" />
            )}
            <div>
              <p className="text-[13px] font-medium text-ink">{item.label}</p>
              <p className="text-[12px] text-ink-muted">{item.rule}</p>
            </div>
          </div>
        ))}
        {block.unseenNote ? (
          <p className="rounded-xl bg-surface px-3 py-2 text-[12px] text-ink-muted">{block.unseenNote}</p>
        ) : null}
      </div>
    </CardFrame>
  );
}

function ChecklistCard({ block }: { block: ChecklistBlock }) {
  const [checked, setChecked] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(block.items.map((i) => [i.id, i.done])),
  );

  return (
    <CardFrame title={block.title} badge="Checklist">
      <ul className="space-y-1.5">
        {block.items.map((item) => {
          const isDone = checked[item.id] ?? item.done;
          return (
            <li key={item.id}>
              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-line/70 bg-canvas px-3 py-2 hover:bg-surface/60">
                <input
                  type="checkbox"
                  checked={isDone}
                  onChange={() => setChecked((cur) => ({ ...cur, [item.id]: !isDone }))}
                  className="size-4 accent-[var(--accent)]"
                />
                <span className={cn("flex-1 text-[13px]", isDone ? "text-ink-muted line-through" : "text-ink")}>
                  {item.label}
                </span>
                {item.tag ? (
                  <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-medium text-ink-muted">
                    {item.tag}
                  </span>
                ) : null}
              </label>
            </li>
          );
        })}
      </ul>
    </CardFrame>
  );
}

function TableCard({ block }: { block: TableBlock }) {
  return (
    <CardFrame title={block.title} subtitle={block.caption} badge="Schedule">
      <div className="overflow-x-auto rounded-xl border border-line/80 bg-canvas">
        <table className="w-full border-collapse text-left text-[12px]">
          <thead>
            <tr className="border-b border-line bg-surface/70">
              {block.headers.map((h) => (
                <th key={h} className="px-3 py-2 font-medium text-ink-muted">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line/70">
            {block.rows.map((row, idx) => (
              <tr key={idx}>
                {row.map((cell, ci) => (
                  <td key={ci} className="px-3 py-2 text-ink">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </CardFrame>
  );
}

export function ModelArtifactCard({
  block,
  onOpen3d,
}: {
  block: Artifact3dBlock;
  onOpen3d?: (block: Artifact3dBlock) => void;
}) {
  return (
    <div className="my-2 overflow-hidden rounded-2xl border border-line bg-raised shadow-[0_2px_6px_rgba(53,50,46,0.06)] transition-all hover:border-line-strong">
      <button
        type="button"
        onClick={() => onOpen3d?.(block)}
        disabled={!block.artifactId || block.previewOnly}
        className="group block w-full rounded-2xl text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-default"
        aria-label={block.artifactId && !block.previewOnly ? `Open ${block.title} in interactive 3D viewer` : `${block.title} preview only`}
      >
        <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-line bg-surface">
          {/* Static axonometric SVG or captured snapshot image (never mounts live WebGL inline in chat cards) */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={block.thumbnailUrl}
            alt={`${block.title} 3D architectural preview`}
            className="size-full object-contain"
          />
          <span className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full border border-line/80 bg-raised/92 px-2.5 py-1 text-[11px] font-medium text-ink backdrop-blur-sm">
            <Box className="size-3.5 text-accent" />
            <span>3D Model</span>
          </span>
          <span className="absolute right-3 bottom-3 inline-flex items-center gap-1.5 rounded-full bg-ink/85 px-3 py-1.5 text-[12px] font-medium text-canvas backdrop-blur-sm transition-transform group-hover:scale-105">
            <Maximize2 className="size-3.5" />
            <span>{block.artifactId && !block.previewOnly ? "Open 3D Viewer" : "Preview only"}</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <div className="min-w-0">
            <h3 className="truncate font-display text-[17px] font-medium text-ink">{block.title}</h3>
            <p className="truncate text-[12px] text-ink-muted">{block.subtitle ?? block.summary}</p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted num">
            <span className="rounded-full bg-surface px-2 py-0.5">{block.stats.walls} walls</span>
            <span className="rounded-full bg-surface px-2 py-0.5">{block.stats.forms} forms</span>
            {block.stats.floorAreaSqm ? (
              <span className="rounded-full bg-matcha/70 px-2 py-0.5 font-medium text-ink">
                {block.stats.floorAreaSqm} m²
              </span>
            ) : null}
          </div>
        </div>
      </button>
      {block.artifactId ? (
        <Link href={`/app/creations/${encodeURIComponent(block.artifactId)}/sheet`} className="inline-flex min-h-10 items-center px-4 text-sm font-medium text-accent hover:underline">Open jury sheet</Link>
      ) : null}
      {block.sketchUrl ? <a href={block.sketchUrl} download="studio-sketch.svg" className="inline-flex min-h-10 items-center px-4 text-sm font-medium text-accent hover:underline">{block.sketchLabel ?? "Download vector sketch"}</a> : null}
    </div>
  );
}

function SheetArtifactCard({ block }: { block: ArtifactSheetBlock }) {
  return (
    <CardFrame title={block.title} subtitle={`${block.size} · ${block.orientation}`} badge="Design Sheet">
      {block.pdfBase64 ? <a href={`data:application/pdf;base64,${block.pdfBase64}`} download="studio-presentation.pdf" className="mb-3 inline-flex min-h-10 items-center font-medium text-accent hover:underline">Download vector PDF</a> : null}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {block.sections.map((s) => (
          <div key={s.id} className="rounded-xl border border-line/80 bg-canvas p-3">
            <p className="text-[11px] font-semibold tracking-wide text-ink-muted uppercase">{s.label}</p>
            <p className="mt-1 text-[12px] leading-relaxed text-ink">{s.text}</p>
          </div>
        ))}
      </div>
    </CardFrame>
  );
}

function DocumentCard({ block }: { block: DocumentBlock }) {
  const [copied, setCopied] = useState(false);

  function copyDoc() {
    navigator.clipboard?.writeText(block.copyText).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <CardFrame title={block.title} badge="Reference Brief">
      <div className="space-y-2.5">
        {block.sections.map((s) => (
          <div key={s.heading} className="rounded-xl border border-line/80 bg-canvas px-3 py-2.5">
            <h4 className="text-[13px] font-semibold text-ink">{s.heading}</h4>
            <p className="mt-0.5 text-[12px] leading-relaxed text-ink-muted">{s.body}</p>
          </div>
        ))}
        <button
          type="button"
          onClick={copyDoc}
          className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-[12px] font-medium text-ink hover:bg-surface/80"
        >
          {copied ? <Check className="size-3.5 text-accent" /> : <Copy className="size-3.5" />}
          <span>{copied ? "Copied brief" : "Copy reference notes"}</span>
        </button>
      </div>
    </CardFrame>
  );
}

function ErrorRecoveryCard({
  block,
  onPickPrompt,
}: {
  block: ErrorRecoveryBlock;
  onPickPrompt?: (prompt: string) => void;
}) {
  return (
    <CardFrame title={block.title} badge="Needs attention" tone="bg-clay-soft/45">
      <p className="text-[13px] text-ink">{block.message}</p>
      {block.suggestions.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {block.suggestions.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => onPickPrompt?.(s.prompt)}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-raised px-3 py-1.5 text-[12px] font-medium text-ink hover:bg-surface"
            >
              <RefreshCw className="size-3" />
              <span>{s.label}</span>
            </button>
          ))}
        </div>
      ) : null}
    </CardFrame>
  );
}

export function GenUiRenderer({
  block,
  onOpen3d,
  onOpenMonument,
  onPickPrompt,
}: {
  block: GenUiBlock;
  onOpen3d?: (block: Artifact3dBlock) => void;
  onOpenMonument?: (block: ArtifactMonumentBlock) => void;
  onPickPrompt?: (prompt: string) => void;
}) {
  switch (block.type) {
    case "calculator":
      return <InteractiveCalculatorCard block={block} />;
    case "palette":
      return <PaletteCard block={block} />;
    case "material_board":
      return <MaterialBoardCard block={block} />;
    case "comparison":
      return <ComparisonCard block={block} />;
    case "geometry_protection":
      return <ProtectionCard block={block} />;
    case "checklist":
      return <ChecklistCard block={block} />;
    case "table":
      return <TableCard block={block} />;
    case "artifact_3d":
      return <ModelArtifactCard block={block} onOpen3d={onOpen3d} />;
    case "artifact_monument":
      return <CardFrame title={block.title} subtitle="Monuments of India · source model" badge="3D model">
        <button type="button" onClick={() => onOpenMonument?.(block)} className="rounded-md border border-line px-3 py-2 text-sm text-ink hover:bg-surface">Open source model</button>
      </CardFrame>;
    case "artifact_sheet":
      return <SheetArtifactCard block={block} />;
    case "document":
      return <DocumentCard block={block} />;
    case "error_recovery":
      return <ErrorRecoveryCard block={block} onPickPrompt={onPickPrompt} />;
    default:
      return (
        <div className="my-2 rounded-xl border border-line bg-surface px-3 py-2 text-[12px] text-ink-muted">
          Unsupported interactive card type.
        </div>
      );
  }
}
