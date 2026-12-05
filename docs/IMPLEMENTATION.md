# Implementation plan and file ownership

Foundation (lead, done before dispatch): tokens, shell, auth, Supabase clients, schema + RLS, Vision schemas,
calculator registry, storage + file-signature helpers, UI primitives.

Shared, lead-owned (agents read, do not restructure; small additive edits OK and must be reported):
`src/app/globals.css`, `src/app/layout.tsx`, `src/app/app/layout.tsx`, `src/components/ui/*`, `src/components/shell/*`,
`src/lib/{env,utils,storage}.ts`, `src/lib/supabase/*`, `src/lib/security/*`, `src/lib/vision/schemas.ts`,
`src/types/db.ts`, `supabase/migrations/20261203000001_init.sql`, `src/features/calculators/registry.ts`.
Schema changes go in a *new* migration file owned by the agent that needs it.

| Agent | Owns |
|---|---|
| C — Computation | `src/lib/calc/**`, `src/features/calculators/**` (except registry), `src/app/app/measure/**`, `tests/unit/calc/**` |
| D — Workspace | `src/features/projects/**`, `src/app/app/projects/**`, `tests/unit/projects/**` |
| E — Vision intelligence | `src/lib/gemini/**`, `src/app/api/vision/**`, `src/lib/vision/**` (except schemas.ts), `src/lib/architecture/**` (knowledge library, AAT data, precedents, design checks and the façade critic), `scripts/curate-aat.mjs` (dev-only), `tests/unit/architecture/**`, `src/features/vision/**` except the F folders below, `src/app/app/vision/**`, `tests/unit/vision/**` |
| F — Visual computing | `src/lib/image-processing/**`, `src/lib/geometry/**`, `src/features/vision/{editor,prepare,geometry3d,export}/**`, `tests/unit/visual/**` |
| A — Studio & design | `src/features/dashboard/**`, `src/features/settings/**`, `src/app/app/page.tsx`, `src/app/app/settings/**`, `src/app/api/account/**`, loading/error/not-found files under `src/app/app/` root |
| G — QA (after integration) | `tests/e2e/**`, `playwright.config.ts`, fixes routed back |

## Cross-agent interfaces
- Calculator → project: `saveCalculation({ calculator, label, inputs, result, summary, projectId })` server action in
  `src/features/calculators/actions.ts` (C). Projects page lists `calculator_entries` where `project_id = id` (D reads the table).
- Project specs → Vision: `getConfirmedSpecs(projectId)` in `src/features/projects/specs.ts` (D) returns
  `{ key, label, category, value, unit }[]` with provenance `confirmed` only. Vision may *propose* specs with
  `proposeSpecs(projectId, facts)` (D) which inserts non-confirmed rows only where no row exists.
- Vision F components (client-only, lazy-loaded by E with `next/dynamic`, `ssr:false`):
  - `ConstraintEditor` — `src/features/vision/editor/constraint-editor.tsx`
    `{ imageUrl: string; width: number; height: number; annotations: Annotation[]; elements?: Element[]; onChange(a: Annotation[]): void }`
  - `PreparePanel` — `src/features/vision/prepare/prepare-panel.tsx`
    `{ imageUrl: string; width: number; height: number; transforms: Transform[]; annotations: Annotation[]; onTransformsChange(t: Transform[]): void; onAssets(a: PreparedAsset[]): void }`
    with `PreparedAsset = { role: "cleaned"|"annotated"|"constraint_map"|"mask_editable"|"mask_protected"; blob: Blob; width: number; height: number }`
  - `GeometryStudio` — `src/features/vision/geometry3d/geometry-studio.tsx`
    `{ geometry: Geometry; onChange(g: Geometry): void; onCapture(blob: Blob): void }`
  - `buildRenderingPackage(input: PackageInput): Promise<Blob>` — `src/features/vision/export/package.ts`
    `PackageInput = { title: string; files: { name: string; blob: Blob }[]; prompt: CompiledPrompt; spec: DesignSpec | null; answers: Answers; analysis: Analysis | null }`
- Gemini analysis copy: `makeAnalysisCopy(file: Blob, maxEdge = 1600): Promise<{ blob: Blob; width; height }>` in
  `src/lib/image-processing/analysis-copy.ts` (F).
