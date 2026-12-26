# Studio Phase 2K — Artifact Payload Investigation

## Root Cause Summary

Before Phase 2K, opening a persisted `3d_model` artifact at `/app/artifacts/[id]` rendered a text placeholder (`"Loaded 3d_model artifact payload"`) instead of an interactive 3D viewport.

Two integration gaps caused this:

1. **Viewer Payload Handling (`src/components/artifacts/artifact-presentation.tsx`):**
   - `ArtifactPresentation` only parsed 2D `Geometry.safeParse(active.payload)`.
   - Any non-2D artifact (including `kind: "3d_model"`) fell through to a placeholder `<pre>` block displaying `"Loaded 3d_model artifact payload"`.

2. **Persistence Payload Completeness (`src/app/api/ask/[endpoint]/route.ts`):**
   - When `saveArtifact()` persisted `3d_model` artifacts from `/api/ask/[endpoint]`, the payload stored `category`, `prompt`, and `revisionMeta` without validated `ScenePlan`, `SceneManifest`, or `paintHex`.

## Resolution

- Updated `src/app/api/ask/[endpoint]/route.ts` to validate and persist:
  - `scenePlan` (`ScenePlan.safeParse(...)`)
  - `manifest` (`SceneManifest.parse(...)`, `version: 1`)
  - `paintHex` (`#4a5568` for default architecture, `#1c2228` when dark/charcoal/slate refinement is requested, `#1d4ed8` for default vehicle)
  - `revisionMeta` (`logicalArtifactId`, `revisionNumber`)
- Updated `src/components/artifacts/artifact-presentation.tsx` to detect `3d_model` / `ScenePlan` payloads, mount `Artifact3DViewport`, and display persisted `Details` metadata (type, category, revision, object count, dimensions, lighting preset, `paintHex`, and materials).
