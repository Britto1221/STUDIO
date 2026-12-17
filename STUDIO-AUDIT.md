# Studio — Complete Application Architecture, Connectivity & Redundancy Audit

- **Repository**: `C:\prompt-enhancer\studio-pascal`
- **Branch**: `codex/studio` (merged with `main` at `0c0a1f2eec78d5fcca158bc2f76d9e65c50b9e97`)
- **Audit Scope**: Strictly read-only inspection of source code, routes, components, rendering pipeline, monorepo dependencies, state/persistence, build chunks, and security/deployment surfaces. No source files were altered.

---

## A. Application Overview

Studio is a monorepo architectural modeling and visualization application built by integrating custom architectural intelligence, parametric solid modeling, presentation path tracing/PBR rendering, and engineering calculators into [pascalorg/editor](https://github.com/pascalorg/editor).

1. **Core Architectural Editor Layer (`packages/*` + `apps/editor/components/scene-loader.tsx`)**:
   - Interactive 2D/3D CAD scene graph (`@pascal-app/core`), declarative node/material definitions (`@pascal-app/nodes`), WebGPU/WebGL2 viewport renderer with TSL post-processing (`@pascal-app/viewer`), native editor chrome/tools (`@pascal-app/editor`), and local-first or Postgres persistence (`@pascal-app/mcp/storage`).
2. **Studio Intelligence & Presentation Layer (`apps/editor/components/*` + `apps/editor/lib/*`)**:
   - Mounted natively inside the editor sidebar (`columnTabId="studio"`) via `StudioPanel` (`apps/editor/components/studio-panel.tsx`), replacing nothing in Pascal's authoritative scene graph while exposing:
     - Multi-stage AI architectural workflow (`Design`, `Reconstruct`, `Refine`, `Inspect`) backed by `/api/studio` (`studio-provider.ts`) and validated execution on `openDetachedScene` (`studio-engine.ts`).
     - Persistent structured specification planning (`plan_architecture` in `studio-plan.ts`).
     - Declarative general-purpose parametric CSG/NURBS-like forms (`architectural_form` in `studio-forms.ts`) compiled into native `imported-mesh` nodes with live re-editable `FormParamInspector` metadata.
     - Request-specific spending reservations and token metering (`studio-pricing.ts`, `studio-provider.ts`).
     - Deterministic multi-view orthographic/perspective/section exports (`studio-views.ts`), lazy HDRI + WebGPU path-traced / WebGL PBR still presentation rendering with bilateral denoising (`lib/geometry/still-*.ts`), architectural calculators (`studio-measure.tsx`, `lib/calc/*`), workspace briefs/notes, and `.studio.json` IndexedDB backup/restore (`studio-storage.ts`).
3. **Dual Runtime Topology**:
   - **Local Loopback Desktop (`node scripts/studio.mjs`)**: Binds `127.0.0.1:3002`, sets `PASCAL_AUTH=loopback`, uses local SQLite (`~/.pascal/data/pascal.db` or `PASCAL_DATA_DIR`), filesystem thumbnails/shares/artifacts, and `.studio-private/` file ledger/locks.
   - **Vercel Serverless + Supabase/Postgres**: Configured via `apps/editor/vercel.json`, `turbo.json`, stateless HMAC `pascal_session` cookies over Supabase GoTrue Auth (`apps/editor/lib/self-host-auth.ts`, `lib/supabase-auth.ts`), per-user `ownerId` scene isolation (`lib/scene-access.ts`), `PostgresSceneStore`/`PostgresArtifactStore` (`packages/mcp/src/storage/postgres-scene-store.ts`), and Postgres `studio_ai_ledger`/`studio_ai_settings` guarded by `pg_advisory_xact_lock`.

---

## B. Complete Page, Layout & Major Interface Inventory

### 1. Next.js Routes, Layouts & Redirects (`apps/editor/app/` & `next.config.ts`)

| Name / Pattern | Source File | Purpose & Functionality | Entry Points | Destinations | Auth & Status |
|---|---|---|---|---|---|
| **Root Layout** | `apps/editor/app/layout.tsx` | Wraps all routes with fonts (`GeistVF`, `GeistMonoVF`, `GeistPixelSquare`, `Barlow`, `Inter`), locale detection (`x-pascal-locale`), `<ClientBootstrap>` (`../lib/bootstrap.ts`), and dev-only `<Agentation />`. | All page routes | Children | Active; SSR + eager client bootstrap |
| `/` (Dashboard) | `apps/editor/app/page.tsx` | Native Studio dashboard listing active/archived project cards (`StudioProjects`), `CreateProjectButton`, Settings link, Sign out button (in `password`/`supabase` mode), and `.studio.json` backup import. | `AppHomeLink`, `EditorNavbar`, `SettingsPage`, `ImportPage`, `ScenePage`, `EmbedViewer`, crash fallback | `/project/[id]`, `/settings`, `POST /api/auth/logout` | Gated by `proxy.ts`; filters `listScenes({ ownerId })` in `supabase` mode. Active & UI-reachable. |
| `/login` | `apps/editor/app/login/page.tsx` + `login-form.tsx` | Adaptive authentication card: single password (`password` mode) or Sign in / Create account email+password tabs (`supabase` mode). | `proxy.ts` redirect, `/api/auth/logout`, `/auth/callback` fallback | `next` param (validated by `safeNextPath`) or `/` | Open in `proxy.ts` (`OPEN_PATHS`). Active; no explicit link from signed-out nav (redirect-driven). |
| `/setup` | `apps/editor/app/setup/page.tsx` | Static configuration checklist listing `PASCAL_ADMIN_PASSWORD`, `PASCAL_PUBLIC_URL`, `PASCAL_SCENE_API_TOKEN`, `PASCAL_AUTH=proxy`. | `proxy.ts` redirect when `resolveAuthMode` is `'unconfigured'` | None | Open in `proxy.ts` (`OPEN_PATHS`). Active security wall; UI-orphaned. |
| `/auth/callback` | `apps/editor/app/auth/callback/route.ts` | Verifies Supabase `token_hash` & `type` via `/auth/v1/verify`, mints `pascal_session` cookie. | Email confirmation links sent by `POST /api/auth/signup` | `safeNextPath(next)` or `/login?error=verification_failed` | Open in `proxy.ts` (`OPEN_PATHS`). Active in `supabase` mode when confirm email is enabled. |
| `/settings` | `apps/editor/app/settings/page.tsx` | Displays `Public URL`, runtime version, storage mode (`Postgres / Supabase` vs `PASCAL_DATA_DIR`), `PASCAL_SCENE_API_TOKEN` agent status, account sign-out (`password`/`supabase`), and external Pascal GitHub/docs links. | Home header Settings icon (`app/page.tsx:55`) | `/`, `POST /api/auth/logout`, external URLs | Gated by `proxy.ts` + `getServerComponentAuth`. Active & UI-reachable. |
| `/project/[id]` | `apps/editor/app/project/[id]/page.tsx` | Loads stored scene graph via `operations.loadStoredScene(id)` in RSC and mounts `<SceneLoader>` (full interactive 2D/3D editor + Studio AI sidebar). Renders not-found card on missing/unauthorized scenes. | `SceneCard`, `CreateProjectButton`, `ImportClient`, `SampleClient`, `studio-storage.ts:290` (`restore`), `/editor/:id` & `/scene/:id` redirects | `/` (via `EditorNavbar` or not-found card), `/embed/[id]` (new tab via `SharePanel`) | Gated by `proxy.ts` + `canAccessScene(scene, request)`. Active & UI-reachable. |
| `/embed/[id]` | `apps/editor/app/embed/[id]/page.tsx` + `components/embed-viewer.tsx` | Read-only shared 3D/2D `<Viewer>` with `EmbedCameraControls`, optional HUD (`?ui=0` hides chrome), and "Made with Studio" link. | Share URL generated by `components/share-panel.tsx` | `/` (`target="_blank"`) | Open in `proxy.ts` (`OPEN_PREFIXES`); guarded by `isSceneShared(id)`. Active & reachable via share copy link. |
| `/import` | `apps/editor/app/import/page.tsx` + `import-client.tsx` | External build hand-off (`/import?src=<https-url>[&name=...]`). Fetches client-side, validates build JSON, previews stats, and creates scene on confirm. | External tool links only (**no internal UI link**) | `/project/[id]` (after `POST /api/scenes`), `/` | Gated by `proxy.ts`. **UI-orphaned upstream route**. |
| `/samples/[id]` | `apps/editor/app/samples/[id]/page.tsx` + `sample-client.tsx` | Dev-only benchmark loader (`rack-hall`, `colosseum-arc` from `@pascal-app/nodes/element-fragments`). Calls `notFound()` when `NODE_ENV === 'production'`. | Manual dev URL only (**no UI link**) | `/project/[id]` (via `router.replace`) | Gated by `proxy.ts`. **UI-orphaned dev-only route**. |
| Redirects | `apps/editor/next.config.ts` | Temporary (`permanent: false`) aliases: `/editor/:id` -> `/project/:id`, `/scenes` -> `/`, `/scene/:id` -> `/project/:id`. | Legacy URLs / MCP metadata (`editorUrl`) | Dashboard or Project Editor | Active in Next.js router. |

### 2. Editor Sidebar Tabs vs. Dialogs & Studio Sub-Tabs (Not Pages)

Inside `/project/[id]`, `<SceneLoader>` configures `packages/editor` `layoutVersion="v2"` (`EditorLayoutV2`, `editor-layout-v2.tsx`) with one persistent `MenuColumn` (`SideMenu` in `packages/editor/src/components/ui/sidebar/tab-bar.tsx`), one persistent `ChatColumn` (`columnTabId="studio"`), and one swappable `ToolColumn`:

- **Primary Left Rail Tabs (`scene-loader.tsx:190-227`)**:
  - `Design` section: `Build` (`BuildTab`), `Paint` (`PaintPanel`), `Items` (`EditorItemsPanel`).
  - `Project` section: `Site` (built-in `SitePanel`), plugin host panels merged under `Plugins` (`PluginsMenuPanel` / `PluginsView`: `trees`, `environment`, `bones`, `mint`, `pool`, `landscape`, `bath-space`, `streetscape`, `webxr`), `Files` (`StudioShortcut` opening Studio `Library`), `Capture` (`StudioShortcut` opening Studio `Views`).
  - Dedicated AI column: `Chat` (`StudioPanel`, stays mounted across tab switches with `hidden` + `inert` so streams/timers do not unmount).
  - Footer: `Settings` (built-in `SettingsPanel` with tabs `scene`, `export`, `preferences`; its `project` tab at `settings-panel/index.tsx:626` is **unreachable** in `apps/editor` because `SceneLoader` does not pass `settingsPanelProps`).
- **StudioPanel Internal Sub-Tabs (`apps/editor/components/studio-panel.tsx:1283`)**:
  - `Chat`: Conversation thread switcher (via `menuNested`/`menuActions` portals), `Architect` options (`Intent`: `Reconstruct`/`Design`/`Refine`/`Inspect`; `Crop`: 5 options), attachments (up to 6 images/PDF pages), persistent `Plan` card (`data-testid="architectural-plan"`), `QualityGates` card (`data-testid="quality-gates"`), collapsible `Activity` step journal, and conditional `FormParamInspector` overlay for selected `imported-mesh` with `metadata.studioForm`.
  - `Views`: Front compass orientation, High resolution toggle, 9 deterministic views + `plan`, `interior`, `exploded`, `current`, `all elevations`, `all views`, unscaled A3 `Print sheets`, WebGPU/WebGL **Presentation** still renderer (`9` lighting modes, `3` styles, `4` lens presets, `16/32/64` spp, `size`, `denoise`), and **Saved cameras**.
  - `Measure`: Embeds `<Measure>` (`components/studio-measure.tsx`) powered by `lib/calc/*`.
  - `Workspace`: Project brief (`book.description`), share-in-AI checkbox (`book.share`), categorized entries (`Notes`, `Tasks`, `Milestones`, `Faculty corrections`, `Design requirements`, `Specifications`, `Decisions`, `Deliverables`).
  - `Library`: Local `.studio.json` `Backup`, `Duplicate`, `Restore a copy` (120 MB limit), plus saved files & rendered captures list.
  - `Settings`: `/api/studio` status, `Run limit in USD`, `Monthly limit in USD`, usage ledger table, `Protect selection` / `Release protected nodes`, and interactive viewport lighting (`Time of day` + `Weather`).
- **Modal Dialogs & Popovers**:
  - `RenameDialog` & `DeleteDialog` (`components/scene-card.tsx`), `SharePanel` (`components/share-panel.tsx` inside `EditorNavbar`), `LoadBuildDialog` & `VisualJson` (`packages/editor` `SettingsPanel`), `SaveStatus` / conflict toast (`scene-loader.tsx:417-453`), `ActionMenu` & `HelperManager`.

---

## C. Navigation & Page Connectivity

### User Journey Trace
1. **Unauthenticated entry on Vercel (`supabase` mode) / Self-Host (`password` mode)**: `proxy.ts` intercepts `/` or `/project/[id]` -> `307` redirect to `/login?next=...`. Visitor signs in or creates an account via `LoginForm` (`POST /api/auth/login` or `POST /api/auth/signup`, plus email verification via `/auth/callback`) -> sets HttpOnly `pascal_session` cookie -> `router.push(next)`. (On unconfigured network hosts, `proxy.ts` redirects all pages to `/setup`).
2. **Root Dashboard (`/`)**: Loads user's saved scenes in RSC (`fetchScenes(ownerId)`), hydrates client `StudioProjects` metadata from IndexedDB `studio:<id>:book` (search, archive toggle), and provides:
   - `CreateProjectButton` -> `POST /api/scenes` (`EMPTY_GRAPH`) -> `router.push('/project/' + id)`
   - `SceneCard` link -> `<Link href="/project/[id]">` (plus `Rename` `PATCH` / `Delete` `DELETE` modal dialogs)
   - `Import backup` (`.studio.json`) -> `restore()` -> `POST /api/scenes` -> `location.assign('/project/' + id)`
   - `<Link href="/settings">` -> Settings page (`/settings`)
   - `<form action="/api/auth/logout">` -> clears cookie -> `/login`
3. **Project Editor (`/project/[id]`)**:
   - RSC loads graph (`operations.loadStoredScene`), verifies `canAccessScene`, mounts `<SceneLoader>`.
   - Real-time state stays client-side in `Editor` + `useScene` + `useViewer` + `StudioPanel`, with debounced `PUT /api/scenes/[id]` autosaves, `POST /api/scenes/[id]/thumbnail` WebP captures, and `EventSource('/api/scenes/[id]/events')` SSE sync.
   - `EditorNavbar` navigates back `<Link href="/">` or opens `SharePanel` (`POST /api/scenes/[id]/share`) generating public `/embed/[id]` / `/embed/[id]?ui=0` URLs.
   - Inside `StudioPanel`, `Duplicate` exports current scene & attachments and `restore()` navigates via `location.assign('/project/' + newId)`.

### Connectivity Flowchart

```mermaid
flowchart TD
  Start["Browser Request"] --> Proxy{"proxy.ts gateRequest"}
  Proxy -->|"Unconfigured host"| Setup["/setup (Static Env Guide)"]
  Proxy -->|"Signed out (password / supabase)"| Login["/login (Sign in / Create account)"]
  Login -->|"Email link"| Callback["/auth/callback -> Verify -> Set Cookie"]
  Callback --> Dash["/ (Dashboard: StudioProjects + Create)"]
  Login -->|"POST /api/auth/login or /signup"| Dash
  Proxy -->|"Shared embed prefix"| Embed["/embed/id (Read-only Viewer)"]
  Proxy -->|"Authenticated or loopback"| Dash
  Proxy -->|"Direct external URL"| Import["/import (Orphaned External Importer)"]
  Proxy -->|"Dev URL only"| Samples["/samples/id (Orphaned Dev Benchmark)"]

  Dash -->|"Link /project/id or Create"| Project["/project/id (SceneLoader + Pascal Editor)"]
  Dash -->|"Restore .studio.json backup"| Project
  Dash -->|"Link /settings"| Settings["/settings (Account, URL, Agent Token)"]
  Dash -->|"POST /api/auth/logout"| Login
  Settings -->|"Link /"| Dash
  Settings -->|"POST /api/auth/logout"| Login
  Import -->|"POST /api/scenes"| Project
  Samples -->|"POST /api/scenes (dev only)"| Project

  Project -->|"EditorNavbar Link /"| Dash
  Project -->|"SharePanel Copy Link"| Embed
  Project -->|"Studio Library Duplicate"| Project
  Embed -->|"Made with Studio Link /"| Dash
```

### Identified Navigation & UI Defects
1. **Orphaned Routes**: `/import`, `/samples/[id]`, and `/setup` have zero inbound UI links (`/setup` is security-redirected cleanly; `/import` and `/samples/[id]` are external/dev-only).
2. **Invalid List HTML (`apps/editor/components/studio-projects.tsx:55-60`)**: `<ul className="grid ...">` wraps `<li key={scene.id}><ul><SceneCard scene={scene} /></ul>...` while `SceneCard` already renders an outer `<li>`, creating nested `<li><ul><li>...</li></ul></li>`.
3. **Unreachable `SettingsPanel` `'project'` Tab**: `SceneLoader` never passes `settingsPanelProps` to `<Editor>`, making `SettingsPanel`'s `'project'` tab (`packages/editor/.../settings-panel/index.tsx:626`) dead in `apps/editor`.
4. **Mobile Panel ID Mismatch**: `EditorLayoutMobile` (`packages/editor/.../editor-layout-mobile.tsx:90`) checks `activePanel === 'ai'` whereas `apps/editor` names the chat tab `'studio'`, and `studio-files`/`studio-capture` tabs omit `mobileIcon`/`mobileDefaultSnap` in `SceneLoader`.

---

## D. Module Connectivity Audit

### System Interaction Summary

| Module | Primary Source Files | Responsibilities & Data Flow |
|---|---|---|
| **Native Dashboard** | `app/page.tsx`, `components/studio-projects.tsx`, `scene-card.tsx`, `create-project-button.tsx` | Lists scenes from `getSceneOperations()`, overlays `studio:<id>:book` metadata from IndexedDB, handles project create/rename/delete/archive/restore. |
| **Native Editor & Core** | `components/scene-loader.tsx`, `packages/editor`, `packages/core`, `packages/nodes` | Manages scene graph (`useScene`), spatial indexing (`sceneRegistry`), undo/redo (`temporal`), build tools, node slot schemas (`node-slots/index.ts`), and native 3D/2D `Editor`. |
| **AI Sidebar & Journal** | `components/studio-panel.tsx`, `lib/studio-storage.ts` | Manages multi-thread `Journal` + pending retry hashes in IndexedDB, image/PDF rasterization, local view interception (`localViews`), and up to 6-stage `POST /api/studio` execution loop + repair loop. |
| **Architectural Planner & Quality Gates** | `lib/studio-plan.ts` | Defines `DESIGN_MODES`, Zod `architecturalPlanSchema` (anchors, forms, principles, dependency `tasks`), persists `:spec` in IndexedDB, advances task status (`advancePlanTasks`), and computes 7 quality gates (`evaluateQualityGates`). |
| **Provider & Knowledge Bridge** | `lib/studio-provider.ts`, `packages/mcp/src/resources/agent-guide.ts`, `lib/studio-pricing.ts` | Dynamically filters `AGENT_TOOL_CONTRACTS` + `AGENT_GUIDE` into mode-specialized prompts, enforces spending limits via `.studio-private` (local) or `studio_ai_ledger` (Postgres) with `:countTokens` / `conservativeInputTokens` pre-reservation. |
| **Scene Compiler & Operations** | `lib/studio-engine.ts`, `lib/studio-readings.ts`, `packages/core/src/agent-operations/*` | `prepare()` reconciles drawing `readings`, blocks script/unsafe keys (`guard`), expands high-level Studio layouts (`envelopes`, `balconies`, `canopies`, `planters`, `bayHoods`, `finScreens`, `columnRows`/`columnArcs`, `openingRows`), runs operations on `openDetachedScene`, verifies via `verify_scene` (`verify-scene.ts`), and emits an undoable patch + `verifySceneModelResult` inspection. |
| **Custom Parametric Geometry** | `lib/studio-forms.ts`, `packages/core/src/schema/nodes/imported-mesh.ts`, `packages/nodes/src/imported-mesh/*`, `studio-panel.tsx` (`FormParamInspector`) | Compiles validated declarative `extrude`, `loft`, `sweep`, `revolve`, `mesh`, `solidTransform` bend, `three-bvh-csg` Booleans, and `array`/`instances` into native `ImportedMeshNode` primitives; preserves `metadata.studioForm` for zero-AI interactive parameter editing. |
| **Interactive & Presentation Rendering** | `packages/viewer`, `lib/geometry/still-renderer.ts`, `still-scene.ts`, `still-render.ts`, `still-grain.ts`, `hdr-environment.ts` | Interactive viewport runs `WebGPURenderer` + TSL `RenderPipeline` (falling back to WebGL2). Presentation still renderer lazily loads `three/webgpu` + `three-gpu-pathtracer/webgpu` + `three-mesh-bvh`, transforms materials (`cloneStillPbr`), loads CC0 `.hdr`s, runs path tracer / WebGPU PBR / WebGL PBR fallback, and applies 3-pass `reduceStillGrain`. |
| **Camera, Multi-View & Exports** | `lib/studio-views.ts`, `packages/core/src/agent-operations/scene-view.ts`, `packages/editor/.../export-manager.tsx`, `thumbnail-generator.tsx`, `snapshot-download.ts` | Computes deterministic bounds & 9 architectural cameras + `plan`/`interior`/`exploded`/sections; dispatches `camera-controls:generate-thumbnail`; saves captures to IndexedDB (`:render:`); prints A3 landscape sheets; exports GLB, USDZ, STL, OBJ, IFC, 3MF, and Floorplan PDF. |
| **Measure & Workspace** | `components/studio-measure.tsx`, `lib/calc/*`, `studio-panel.tsx` | Offline architectural calculators (area, circulation, materials, planning, print, scale, units) saving Markdown/parameter outputs into `book.entries` inside IndexedDB. |
| **Persistence, Access & Auth** | `packages/mcp/src/storage/*`, `lib/self-host-auth.ts`, `lib/supabase-auth.ts`, `lib/scene-access.ts`, `proxy.ts`, `lib/scene-api-security.ts` | Routes between SQLite/disk (`~/.pascal/data`) and Postgres (`pascal_*`, `studio_ai_*`), enforces loop/password/Supabase authentication, owner isolation, optimistic `If-Match` versioning, empty-graph guards, SSE scene events, and shared embed indexing. |

### Module Dependency Diagram

```mermaid
flowchart LR
  subgraph UI["UI Layer (apps/editor + packages/editor)"]
    Dash["Dashboard Pages & Cards"]
    SceneUI["SceneLoader & Editor Shell"]
    Sidebar["StudioPanel (Chat / Views / Measure / Workspace / Library / Settings)"]
  end

  subgraph Intel["Intelligence, Planning & Compilers (apps/editor/lib)"]
    Plan["studio-plan.ts (Spec & Quality Gates)"]
    Engine["studio-engine.ts (expand, prepare, guard)"]
    Forms["studio-forms.ts (CSG, Loft, Sweep, Revolve)"]
    Views["studio-views.ts & lib/calc/*"]
  end

  subgraph Core["Core Authoritative Scene & Operations"]
    SceneStoreState["useScene + sceneRegistry (packages/core)"]
    AgentOps["agent-operations (author_scene, verify_scene, scene-view, paint)"]
    Nodes["@pascal-app/nodes (builtin + imported-mesh)"]
  end

  subgraph Render["Rendering & Export Pipeline"]
    Interactive["@pascal-app/viewer (WebGPU TSL / WebGL2)"]
    Still["still-renderer.ts (PathTracer / WebGL PBR + reduceStillGrain)"]
    ExportMgr["ExportManager & ThumbnailGenerator"]
  end

  subgraph Backend["API, Auth & Persistence"]
    AuthProxy["proxy.ts, self-host-auth.ts, supabase-auth.ts, scene-access.ts"]
    StudioAPI["/api/studio (studio-provider.ts + studio-pricing.ts)"]
    ScenesAPI["/api/scenes/* & /api/artifacts/*"]
    Storage["createSceneStore (SqliteSceneStore / PostgresSceneStore)"]
    IDB["Browser IndexedDB (studio-local)"]
  end

  Dash --> ScenesAPI
  Dash --> IDB
  SceneUI --> Interactive
  SceneUI --> ExportMgr
  SceneUI --> ScenesAPI
  Sidebar --> Plan
  Sidebar --> Engine
  Sidebar --> Views
  Sidebar --> StudioAPI
  Sidebar --> Still
  Sidebar --> IDB
  Engine --> Forms
  Engine --> AgentOps
  AgentOps --> SceneStoreState
  AgentOps --> Nodes
  SceneUI --> SceneStoreState
  Interactive --> SceneStoreState
  Still --> ExportMgr
  ExportMgr --> SceneStoreState
  StudioAPI --> AuthProxy
  StudioAPI --> Storage
  ScenesAPI --> AuthProxy
  ScenesAPI --> Storage
```

---

## E. Architectural Generation Data Flow

1. **Open & Hydrate Project**: `/project/[id]` loads `SceneGraph` from SQLite/Postgres in RSC (`getSceneOperations().loadStoredScene`) -> mounts `<SceneLoader>` -> initializes `useScene`, SSE `/api/scenes/[id]/events`, and `<StudioPanel>`. `StudioPanel` loads `book`, `threads`, `:images`, `:spec` (`PersistedArchitecturalSpec`), and chat `Journal` from IndexedDB (`studio-local`), and fetches `GET /api/studio?scene=...` for usage/limits.
2. **Attach References**: User attaches up to 6 images/PDFs (`studio-storage.ts` `inspectImage` up to `2400px` JPEG, or dynamic `pdfjs-dist` + `/api/studio/pdf-worker` rasterization up to `2600px` with selected crop quadrant), storing data URLs under `<journalKey>:images` and originals under `:file:`.
3. **Select Mode & Submit (`Design` / `Reconstruct` / `Refine` / `Inspect`)**: User submits prompt -> `StudioPanel.run()` checks local camera shortcut `localViews(command)` first (deterministic zero-AI bypass). Otherwise checks `ceiling > 0` and prepares bounded 6-stage loop (`for i = 0..5`), persisting `:pending` `{ signature, id }` for crash/network continuation.
4. **Server Accounting & Gemini Inference (`POST /api/studio`)**:
   - `studio-provider.ts` runs `authorize(req)` (same-origin + session or loopback) -> checks duplicate replay / unresolved reservation by request `id` + payload `digest` -> sums `run`, monthly user, and global spend -> checks `available >= minOutputReserveUsd` **before** calling Google `:countTokens` -> falls back to `conservativeInputTokens` on `404/405/501` -> atomically writes `'pending'` reserve (`usage.lock` file or `pg_advisory_xact_lock` Postgres insert) -> calls Gemini `gemini-4-hydrogen:generateContent` -> records final token/cost metadata and returns `{ stage, meter }`.
5. **Plan Stage (`tool: 'plan_architecture'`)**: `studio-engine.ts` `prepare()` validates `architecturalPlanSchema` without mutating the scene; `StudioPanel` persists `PersistedArchitecturalSpec` to `<journalKey>:spec`, updates `[data-testid="architectural-plan"]`, and applies `presentationDirection` lighting preset/time-of-day.
6. **Construction & Custom Geometry (`author_scene`, `architectural_form`, native tools)**:
   - Deterministic compiler on `openDetachedScene`: validates `readings` consistency -> blocks unsafe script keys -> if `author_scene`, `expand()` compiles parametric `envelopes`, `balconies`, louvered `canopies`, `finScreens`, `planters`, `bayHoods`, `columnRows`/`columnArcs`, and `openingRows` -> runs `authorScene` (`packages/core`, automatic floor/ceiling/wall/opening reconciliation) -> if `architectural_form`, `compileForm()` (`studio-forms.ts`) constructs extrude/loft/sweep/revolve/mesh geometry, applies bends/CSG (`three-bvh-csg`), face metric UVs (`withMetricFaceUvs`), and array transforms into `ImportedMeshNode` (`slots.surface = materialPreset`, `metadata.studioForm = spec`).
   - Always runs `AGENT_OPERATIONS.verify_scene` inside the detached candidate before emitting an undoable scene patch; failures throw concise `formatStageError()` summaries and leave the live scene untouched.
7. **Apply Patch & Technical Check**: `StudioPanel` validates `book.locked` protected node IDs -> commits patch via `applySceneOperationPatch` (which also triggers `SceneLoader.handleSave` debounced `PUT /api/scenes/[id]`) -> calls `advancePlanTasks()` on `<journalKey>:spec`.
8. **Autonomous Visual Inspection & Targeted Repair Loop**: When a build stage finishes (`!step.more && changed`), `StudioPanel` deterministically captures `['front', 'isometric']` via `capture()`, checks pixels via `inspectImage()`, and runs `evaluateQualityGates()`. If blocking issues exist and `i < 5 && repairs < 2`, `StudioPanel` attaches the captured inspection image and issues a bounded repair stage back to `/api/studio`.
9. **Presentation Render & Deterministic Exports**: User opens `Views` (`studio-views.ts` / `still-renderer.ts`) -> adjusts `9` views, sections, lighting presets, lenses, or styles cleanly without any `/api/studio` AI calls -> downloads PNG/WebP views, A3 print PDFs, presentation stills, GLB/USDZ/STL/OBJ/IFC/3MF exports (`ExportManager`), or `.studio.json` backups.

### Observed Workflow Disconnections & Friction
- In `Inspect` mode (`tool === 'answer'`), `studio-panel.tsx:959` calls `evaluateQualityGates(...)` without passing `engineFindings` (defaulting to `[]`), losing earlier `verify_scene` diagnostics.
- `advancePlanTasks()` (`studio-plan.ts:261-275`) marks only the **first** task whose `task.tool === tool` as `done` regardless of `dependsOn` or `run_batch` nested calls.
- The `repairs` cap (`< 2`) shares its counter across truncated responses (`MAX_TOKENS`), `Inspect`-mode write refusals, schema errors, and post-build visual inspection repairs — meaning two syntax recoveries exhaust visual self-correction.
- `still-grain.worker.ts` is disconnected; denoising runs synchronously on the UI thread in `still-renderer.ts`.

### Sequence Diagram

```mermaid
sequenceDiagram
  actor User
  participant UI as StudioPanel & SceneLoader
  participant IDB as IndexedDB (studio-local)
  participant API as /api/studio (studio-provider)
  participant Gemini as Gemini 4 Hydrogen API
  participant Engine as studio-engine + studio-forms + core
  participant Renderer as Interactive & Still Renderer
  participant DB as SQLite or Postgres (/api/scenes)

  User->>UI: Open /project/id
  DB-->>UI: RSC SceneGraph + EventSource SSE
  IDB-->>UI: Load book, threads, specs, attachments
  UI->>API: GET /api/studio?scene=id
  User->>UI: Attach images/PDF, select Mode, Submit prompt

  alt Local View Phrase Detected (localViews)
    UI->>Renderer: frame() + capture() [0 AI calls]
  else Generative Stage Loop (up to 6 stages)
    UI->>IDB: Save :pending { signature, id }
    UI->>API: POST /api/studio
    API->>DB: Check replay/unresolved & budget >= minOutputReserve
    API->>Gemini: POST :countTokens (or conservativeInputTokens fallback)
    API->>DB: Atomic lock & insert status='pending' reserve
    API->>Gemini: POST :generateContent
    Gemini-->>API: Stage JSON + usageMetadata
    API->>DB: Update ledger completed/failed/unresolved + actual usd
    API-->>UI: { stage, meter }

    UI->>Engine: prepare(snapshot, activeLevelId, stage)
    alt tool == plan_architecture
      Engine-->>UI: Validated ArchitecturalPlan (no scene mutation)
      UI->>IDB: Persist :spec + advancePlanTasks
    else author_scene / architectural_form / native op
      Engine->>Engine: expand() / compileForm() on openDetachedScene + verify_scene
      Engine-->>UI: Undoable patch + findings + inspection
      UI->>UI: Guard locked IDs -> applySceneOperationPatch
      UI->>DB: Debounced PUT /api/scenes/id + POST thumbnail
    end

    opt Final stage with scene mutations (bounded repairs < 2)
      UI->>Renderer: Capture front & isometric images
      UI->>UI: inspectImage() + evaluateQualityGates()
      opt Blocking issues remain
        UI->>API: Next stage repair request with inspection image
      end
    end
  end

  User->>Renderer: Presentation Render or Multi-View Export [0 AI calls]
  Renderer-->>User: PNG / A3 PDF / GLB / IFC / USDZ / STL / .studio.json
```

---

## F. Complete Backend & API Endpoint Inventory

| Endpoint | Methods | Source File | Purpose & Callers | Request / Response | Guard, Storage & Status |
|---|---|---|---|---|---|
| `/api/health` | `GET` | `apps/editor/app/api/health/route.ts` | Health probe (CLI/smoke). **No UI caller.** | Out: `{ status, app, version, instanceId, timestamp }` | Open (`OPEN_PATHS`). **Necessary** (hosting/Docker healthcheck). |
| `/api/auth/login` | `POST` | `apps/editor/app/api/auth/login/route.ts` | Sign in (`password` or `supabase` GoTrue). Caller: `LoginForm`. | In: `{ password, email? }`; Out: `204` + cookies or `401/429` | Open (`OPEN_PATHS`); rate-limited (`loginThrottleKey`). **Necessary**. |
| `/api/auth/signup` | `POST` | `apps/editor/app/api/auth/signup/route.ts` | Create user (`supabase` mode only). Caller: `LoginForm`. | In: `{ email, password }`; Out: `{ ok, signedIn, message? }` | Open (`OPEN_PATHS`); rate-limited; hits Supabase GoTrue. **Necessary (Vercel multi-user)**. |
| `/api/auth/logout` | `POST` | `apps/editor/app/api/auth/logout/route.ts` | Clear session cookie & redirect `/login`. Callers: `HomePage`, `SettingsPage`. | Out: `303 Location: /login` | Open (`OPEN_PATHS`). **Necessary**. |
| `/auth/callback` | `GET` | `apps/editor/app/auth/callback/route.ts` | Verify Supabase email `token_hash` & set session cookie. Caller: signup emails. | Query: `token_hash, type, next`; Out: `302/307` | Open (`OPEN_PATHS`); hits Supabase GoTrue `/verify`. **Necessary (Vercel email confirm)**. |
| `/api/plugins/mint/[...path]` | `GET, POST` | `apps/editor/app/api/plugins/mint/[...path]/route.ts` | Upstream Mint plugin proxy (`@mint/pascal-plugin/server`). Caller: Mint plugin UI. | Delegated to plugin | Gated by `proxy.ts`. **Upstream plugin (optional for Studio)**. |
| `/api/scenes` | `GET, POST, OPTIONS` | `apps/editor/app/api/scenes/route.ts` | List/create scenes (`GET` for external MCP/agents; `POST` by `CreateProjectButton`, `ImportClient`, `SampleClient`, `restore`). | `GET` query `projectId?, limit?`; `POST` `{ id?, name, projectId?, graph, thumbnailUrl? }` -> `201 SceneMeta` | Self-guarded (`guardSceneApiRequest`), `ownerId` scoped in `supabase` mode; `SceneStore`. **Necessary**. |
| `/api/scenes/[id]` | `GET, PUT, PATCH, DELETE, OPTIONS` | `apps/editor/app/api/scenes/[id]/route.ts` | Scene CRUD (`GET` external-only; `PUT` by `SceneLoader` autosave; `PATCH` by `SceneLoader`/`SceneCard`; `DELETE` by `SceneCard`). | `If-Match`/`expectedVersion`, `empty_graph_rejected` (`409`), `200`/`204` | Self-guarded + `canAccessScene`; `SceneStore`, thumbnails, shares. **Necessary**. |
| `/api/scenes/[id]/events` | `GET, OPTIONS` | `apps/editor/app/api/scenes/[id]/events/route.ts` | SSE stream polling `listSceneEvents` (250ms, 15s keepalive). Caller: `SceneLoader` `EventSource`. | `text/event-stream` events | Self-guarded + `canAccessScene`; Node runtime; `SceneStore`. **Necessary** *(note: 250ms DB poll SSE under serverless timeout limits can hit Vercel `maxDuration` reconnect loops).* |
| `/api/scenes/[id]/public` | `GET` | `apps/editor/app/api/scenes/[id]/public/route.ts` | JSON read of shared scene (`{ id, name, graph, updatedAt }`). **No UI caller** (`EmbedPage` reads via RSC). | Out: public JSON or `404` | Bypassed by `proxy.ts`; `validatePublicReadRateLimit` + `isSceneShared`. **Legacy / externally readable only**. |
| `/api/scenes/[id]/share` | `GET, POST, OPTIONS` | `apps/editor/app/api/scenes/[id]/share/route.ts` | Toggle scene public share status. Caller: `SharePanel`. | In: `{ shared: boolean }`; Out: `{ shared }` | Self-guarded + `canAccessScene`; disk `shares/` or `pascal_shares`. **Necessary if embed sharing is kept**. |
| `/api/scenes/[id]/thumbnail` | `GET, POST, OPTIONS` | `apps/editor/app/api/scenes/[id]/thumbnail/route.ts` | Store (`<= 5 MB` WebP) / serve project card thumbnail (`SceneLoader`, `SceneCard`). | `image/webp` bytes -> `{ thumbnailUrl }` | Self-guarded + `canAccessScene`; disk `thumbnails/` or `pascal_thumbnails`. **Necessary**. |
| `/api/artifacts/[sha256]` | `GET, PUT, OPTIONS` | `apps/editor/app/api/artifacts/[sha256]/route.ts` | Store/serve immutable content-addressed blobs (`.glb` / text). Caller: `useLocalArtifactStore` (`SceneLoader`, `EmbedViewer`). | Binary bytes (`model/gltf-binary` / `text/plain`) | Self-guarded + anonymous fallback if `isArtifactShared(sha256)`. **Necessary for artifact-backed geometry & embeds**. |
| `/api/studio` | `GET, POST, PUT` | `apps/editor/app/api/studio/route.ts` -> `lib/studio-provider.ts` | AI status/ledger (`GET`), monthly cap (`PUT`), bounded Gemini stage (`POST`). Caller: `StudioPanel`. | JSON `{ id, sceneId, runId, ceiling, request, scene, progress, images[] }` -> `{ stage, meter }` | `proxy.ts` + same-origin + session/loopback `authorize()`, Gemini REST, `.studio-private` or Postgres `studio_ai_*`. **Core Studio endpoint**. |
| `/api/studio/pdf-worker` | `GET` | `apps/editor/app/api/studio/pdf-worker/route.ts` | Serves `pdfjs-dist/build/pdf.worker.min.mjs`. Caller: `studio-storage.ts:117`. | `text/javascript` bundle | `proxy.ts` gated; `createRequire.resolve` + `outputFileTracingIncludes`. **Necessary for PDF attachments**. |

---

## G. State Management & Persistence Architecture

| Data Category | Runtime State / Store | Browser Persistence | Server / DB Persistence | External Service & Known Issues |
|---|---|---|---|---|
| **Architectural Scene Graph** | `useScene` (`packages/core`), `sceneRegistry` | Undo/redo `temporal` in-memory only | SQLite (`scenes` + `scene_revisions` + `scene_events`) OR Postgres (`pascal_scenes` + `pascal_scene_revisions` + `pascal_scene_events`) | None. Dual version guards (`expectedVersion`, empty-graph guard). Keepalive unload flush capped at 64 KB. |
| **Project Card Metadata & Briefs** | React state in `StudioProjects`, `StudioPanel` | IndexedDB `studio:<id>:book` (`entries`, `description`, `share`, `archived`, `locked`, `front`, `units`, `favorites`, `cameras`) | Scene `name`, `ownerId`, `version` in `scenes` / `pascal_scenes` | **Split source of truth**: archive/description/briefs/cameras/units stay browser-local per origin, invisible when opening the same Vercel account on another device/browser! |
| **Conversations & Journal** | React state in `StudioPanel` | IndexedDB `studio:<id>:threads`, `studio:<id>`, `studio:<id>:chat:<thread>` | None | Lost if browser profile storage clears unless exported in `.studio.json`. |
| **Architectural Plan (`:spec`) & Dependencies** | React state (`archSpec`, `qualityEval`) in `StudioPanel` | IndexedDB `<journalKey>:spec` | None | **Critical Bug (`studio-storage.ts:243-271`)**: `backup()` exports `:spec`, but `restore()` throws `Invalid project attachment` whenever `:spec` exists in the `.studio.json` archive! |
| **Reference Images & PDFs** | React state in `StudioPanel` | IndexedDB `<journalKey>:images` (max 6 compressed JPEGs) + `:file:<id>-<name>` blobs | None | Transmitted to Gemini `/generateContent` and `:countTokens` during generation stages. |
| **Custom-Form Parameters** | Stored inside `ImportedMeshNode.metadata.studioForm` in `useScene` | Derived inside scene graph | Saved inside `graph_json` (`scenes` / `pascal_scenes`) | Fully persistent across save/reopen and undo/redo (`metadata.studioForm`). |
| **Materials & Protected IDs** | Scene materials in `useScene`; `book.locked` in React + IDB | IndexedDB `book.locked` | Materials in `graph_json`; `locked` **browser-only** | Protected nodes (`book.locked`) do not roam across browsers/devices. |
| **Saved Cameras & Exports** | `book.cameras` in `StudioPanel` | IndexedDB `book.cameras` & `:render:<filename>` PNG/WebP blobs | Scene thumbnail WebP in `thumbnails/` or `pascal_thumbnails`; shared artifact index in `shares/` or `pascal_shares` | 120 MB limit on `restore()` JSON file; `:render:` blobs stay in browser IDB until explicitly downloaded. |
| **Measure Favorites & History** | React state in `StudioMeasure`, `StudioPanel` | IndexedDB `book.units`, `book.favorites`, `book.entries` | None | Browser-local only. |
| **Editor UI Preferences** | Zustand persist (`useEditor` / viewer) | `localStorage` `'pascal-editor-ui-preferences'` | None | Browser-local only. |
| **Usage Accounting, Reservations & Replays** | React state (`usage`) in `StudioPanel` | `<journalKey>:pending` + `:pending:progress` (crash-resume signature & ID) | Local `.studio-private/` (`monthly`, `usage.lock`, `<id>.json`) OR Postgres (`studio_ai_settings`, `studio_ai_ledger`) | Replays matched by `id` + `digest`; `.studio.json` backup intentionally excludes `.studio-private` ledger records. |

---

## H. Rendering Architecture

1. **Interactive Viewport (`packages/viewer`)**:
   - `<ViewerCanvas>` configures R3F `frameloop: 'never'`; `ViewerEngine` drives `FrameScheduler` (`maxFps = 50` / software `20`).
   - `initializeGpuRenderer` attempts `navigator.gpu.requestAdapter` (`WEBGPU_INITIALIZATION_TIMEOUT_MS = 4000`) and falls back to `webgl2` (`forceWebGL: true`).
   - WebGPU path uses `three/webgpu` `RenderPipeline` with MRT buffers (`output`, `diffuseColor`, `normalView`, `sceneLightingMask`, `velocity`), `LayerPassNode`, `gtao`, `inkedEdges`, `bloom`, `MergedOutlineNode`, and `traa`/`fxaa`. When `'gpu' in navigator` is absent or `?disable=postFx` is set, `post-processing.tsx` calls `renderDirect`.
   - Picking attaches SAH `MeshBVH` (`SceneBvh`, `RenderCompiler` `page-worker.ts`). Section clipping wraps level/content geometry in WebGPU `ClippingGroup` (`section-group.tsx`) + raycast filtering (`filterSectionHits`).
   - **Startup Load Defect**: `apps/editor/app/layout.tsx` -> `client-bootstrap.tsx` -> `apps/editor/lib/bootstrap.ts` runs eagerly on **every route** (including `/login`, `/settings`, `/`), statically importing `@pascal-app/nodes`, 5 plugins, and `@pascal-app/viewer`, and immediately starting dynamic `import()` of the remaining 4 plugins (`line 145`).
2. **Presentation Still Renderer (`apps/editor/lib/geometry/still-renderer.ts`)**:
   - Dynamically imported only on user trigger (`studio-panel.tsx:716`); dynamically imports `three/webgpu`, `three-gpu-pathtracer/webgpu`, and `three-mesh-bvh` (`three-mesh-bvh/webgpu` shimmed in `next.config.ts`).
   - Requests cloned scene + camera from `ExportManager` via window event `'studio:still-source'` (`export-manager.tsx:60-134`, which waits for hidden/exportable tree geometry, snaps levels, expands instanced meshes, freezes deformations, fixes reflected winding, and copies active lights — preserving `Studio` single-authoritative-model invariant!).
   - Converts scenes (`cloneStillPbr`: WebGPU `NodeMaterial` -> `MeshStandardMaterial`, glass -> dielectric `MeshPhysicalMaterial`), loads bundled CC0 `.hdr` maps (`ENVIRONMENTS` under `public/environments/` and `public/hdri/`), builds per-mesh `MeshBVH` in JS on main thread with `setTimeout(0)` yields, and executes:
     1) **WebGPU Path Tracing (`WebGPUPathTracer`)** -> 2) **WebGPU PBR fallback** -> 3) **WebGL PBR fallback (`THREE.WebGLRenderer` + `PMREMGenerator` + `2048px` `PCFSoftShadowMap`)**.
   - **Denoising**: Runs 3-pass edge-preserving `reduceStillGrain` (`still-grain.ts`) **synchronously on the main thread** (`filterStill`), leaving `still-grain.worker.ts` completely unused.
   - **Verification Distinction**: Under headless Chrome/SwiftShader, only the `pbr-webgl` fallback path is browser-verified; physical-GPU `WebGPUPathTracer` convergence + denoising throughput remains unverified on real desktop WebGPU hardware (as recorded in `STUDIO.md:109`).
3. **Snapshots & Multi-View / CAD Exports**:
   - Deterministic `Views` capture (`studio-views.ts`) computes camera plans via `sceneViewPlan` + front orientation + section planes and dispatches `'camera-controls:generate-thumbnail'` to `ThumbnailGenerator` (`thumbnail-generator.tsx`, tiled up to `8192px` via `createSnapshotPipeline` with `ssgi` + `DenoiseNode` + `inkedEdges`, or WebGL fallback).
   - 3D/Print/PDF exports in `ExportManager` load `GLTFExporter`, `USDZExporter`, `OBJExporter`, `STLExporter`, `fflate`, and `@pascal-app/ifc-converter/export` statically at editor mount, while `manifold-3d` (Web Worker + `jsdelivr` fallback), `pdfkit`, and `@pascal-app/geometry-script/sandbox` load dynamically.

---

## I. Repository & Package Dependency Inventory

| Package / App | Source Size (excl. build/deps) | Key Dependencies | Consumers & Role | Assessment |
|---|---|---|---|---|
| `apps/editor` (`editor`) | 944 files, `39.62 MB` (incl. `public/`) | Workspace packages + `next@16.5.1`, `three@0.187`, `three-gpu-pathtracer`, `three-mesh-bvh`, `three-bvh-csg`, `pdfjs-dist`, `postgres`, `zod`, all 8 plugins, `lucide-react` | Main Studio web application (`/` + `/project/[id]` + API routes) | **Essential** (runtime assets & plugin eagerness need pruning) |
| `apps/ifc-converter` (`ifc-converter-app`) | 28 files, `13.55 MB` | `@pascal-app/ifc-converter`, `web-ifc` WASM (`copy-web-ifc-wasm.mjs`) | Standalone IFC-to-Pascal converter app; zero runtime link from `apps/editor` | **Standalone upstream app** (non-essential to `apps/editor`, doubles Vercel turbo build time unless filtered) |
| `packages/core` (`@pascal-app/core`) | 1,449 files, `14.83 MB` | `zustand`, `zundo`, `three`, `zod`, `@pascal-app/nodes` types | Canonical scene schema, temporal undo/redo, `agent-operations`, `openDetachedScene`, registry | **Essential** |
| `packages/editor` (`@pascal-app/editor`) | 1,067 files, `18.33 MB` | `@pascal-app/core`, `@pascal-app/viewer`, `@pascal-app/nodes`, `@pascal-app/ifc-converter`, `@pascal-app/geometry-script`, `three-bvh-csg`, `pdfkit`, `manifold-3d`, `fflate` | Native 2D/3D editor UI, sidebar framework, `ExportManager`, `ThumbnailGenerator`, PDF floorplan exporter | **Essential** (`TabBar`, `SettingsPanel` `project` tab, `v1` layout unused by `apps/editor`) |
| `packages/viewer` (`@pascal-app/viewer`) | 604 files, `5.92 MB` | `three`, `three-mesh-bvh`, `three-bvh-csg`, `howler`, `@pascal-app/core` | Interactive WebGPU/WebGL2 renderer, TSL post-processing, materials, `ClippingGroup`, snapshot pipeline | **Essential** |
| `packages/nodes` (`@pascal-app/nodes`) | 1,817 files, `14.25 MB` | `@pascal-app/core`, `three`, `@react-three/fiber` | Native architectural primitives + procedural geometry + `imported-mesh` + `element-fragments` | **Essential** (`element-fragments` only used by dev `/samples`) |
| `packages/mcp` (`@pascal-app/mcp`) | 205 files, `2.06 MB` | `@modelcontextprotocol/*`, `@hono/node-server`, `postgres`, `@pascal-app/geometry-script`, `zod` | Scene stores (`SqliteSceneStore`, `PostgresSceneStore`, artifact stores), `SceneOperations`, `AGENT_GUIDE` resource | **Essential** (`@hono` & MCP server entrypoints only used by CLI/MCP, not `apps/editor`) |
| `packages/ifc-converter` (`@pascal-app/ifc-converter`) | 61 files, `1.08 MB` | `web-ifc` | Full IFC import (WASM) + pure-TS IFC export (`./export`) | **Export subpath essential**; `web-ifc` importer only used by `apps/ifc-converter` |
| `packages/geometry-script` (`@pascal-app/geometry-script`) | 36 files, `0.79 MB` | `three`, `three-bvh-csg` | Sandboxed worker runtime imported lazily by `packages/editor` and `@pascal-app/mcp` tools | **Optional upstream** (unused by Studio AI/forms, still wired in `packages/editor` scene compiler) |
| `packages/cli` (`@pascal-app/cli`) | 45 files, `0.43 MB` | `@pascal-app/mcp`, builds portable runtime | Standalone CLI / Docker packaging helper | **Optional packaging/CLI** (0 runtime imports in `apps/editor`) |
| `packages/ui` (`@repo/ui`) | 6 files, `0 MB` | ESLint deps | Empty shared UI scaffold | **Completely unused** (`0` imports anywhere) |
| `packages/eslint-config`, `typescript-config`, `tooling/*` | 15 files | Shared `tsconfig` / legacy `eslint` | Workspace config (`@repo/eslint-config` unused where Biome runs) | **Mixed** (`@pascal/typescript-config` essential; `@repo/eslint-config` legacy) |
| Dev / Indirect Deps (`package.json`, `apps/editor/package.json`) | — | `react-grab`, `ultracite`, `ai`, `@ai-sdk/openai`, `@ai-sdk/anthropic`, `agentation`, `react-scan` | `react-grab` & `ultracite` have **0** usages; `@ai-sdk/*` & `ai` only used by CLI `scripts/i18n.ts`; `agentation` statically imported in `layout.tsx` (dev-gated render) | **Cleanup candidates** |

---

## J. Performance Audit

### Measured Metrics & Evidence
- **Large JS Client Chunks (`apps/editor/.next/static/chunks/`)**: Largest emitted client chunk is **`3,903.6 KB` (`~3.81 MB`)**, followed by **`2,038.4 KB` (`~1.99 MB`)**, `1,465.3 KB`, `1,298.2 KB`, and `1,107.3 KB` (12 top chunks total `13.4 MB` uncompressed).
- **Large Static Public Payload (`apps/editor/public/`)**: `33.56 MB` across `material/` (`17.24 MB`), `items/` (`4.50 MB`), `hdri/` (`4.38 MB`), `environments/` (`2.91 MB`), `icons/` (`2.69 MB`), `audios/` (`0.89 MB`), `material-preview/` (`0.70 MB`), `fonts/` (`0.21 MB`), `demos/` (`0.04 MB`).
- **Build & Typecheck Measurements**: Next.js `apps/editor` production compile took `16.6s` (cached workspace packages) to `39s`; clean Vercel full monorepo `turbo run build` across `apps/editor` + `apps/ifc-converter` took **`8m 55s`**.
- **UI & Module Monolith Sizes**: `studio-panel.tsx` (`1,878` lines), `thumbnail-generator.tsx` (`1,384` lines), `studio-forms.ts` (`1,226` lines), `still-renderer.ts` (`1,039` lines).

### Architecture & Runtime Bottlenecks (Observed in Code)
1. **Eager Root Bootstrap Across All Routes (`apps/editor/lib/bootstrap.ts:144-145`)**: Mounted in `app/layout.tsx` via `ClientBootstrap`, causing `/`, `/login`, `/setup`, and `/settings` to import `@pascal-app/nodes`, `@pascal-app/viewer`, `@pascal-app/editor`, and kick off dynamic loads for all 8 plugins before opening `/project/[id]`.
2. **Synchronous Main-Thread Path-Tracer Prep & Denoising (`still-renderer.ts:186-202, 860+`)**: BVH construction (`setTimeout(0)` chunked) and 3-pass bilateral `reduceStillGrain` (`still-grain.ts`) execute on the UI thread, freezing interaction/UI while `still-grain.worker.ts` sits unused.
3. **Unconditional UV Recompute (`studio-forms.ts:withMetricFaceUvs`)**: Every `buildPrimitive()` call recomputes metric UVs over all triangle vertices, discarding explicit `mesh.uvs`, smooth loft arc-length UVs, and sweep UVs.
4. **Eager Static CAD Exporters (`export-manager.tsx:7-31`)**: `GLTFExporter`, `USDZExporter`, `OBJExporter`, `STLExporter`, `fflate`, `StaticGeometryGenerator`, and `@pascal-app/ifc-converter/export` bundle eagerly with `Editor` mount instead of dynamic `import()` on export click.
5. **Eager Dashboard IndexedDB Hydration (`studio-projects.tsx:10-18`)**: Reads every scene's `studio:<id>:book` serially/concurrently (`Promise.all`) on initial dashboard render.
6. **External CDN Fallback in Manifold Print Worker (`print-shell-compiler-manifold-core.ts:40`)**: Falls back to `https://cdn.jsdelivr.net/npm/manifold-3d@3.5.4/manifold.js` if local dynamic import fails in restricted networks.
7. **250ms Polling SSE Loop (`/api/scenes/[id]/events/route.ts:14,73`)**: Polls SQLite/Postgres 4x/sec per open editor tab — harmless on local loopback, but generates steady serverless invocations and DB load under Vercel multi-user load unless gated or replaced with manual/dirty-save checks.
8. **Typecheck Bypass on `next build` (`apps/editor/next.config.ts:20`)**: `typescript: { ignoreBuildErrors: true }` defers type checking to separate `check-types` / `tsc --noEmit` commands.

---

## K. Redundancy & Unused Functionality Findings

| Finding & Location | Evidence | Removal / Consolidation Benefit | Affected Dependencies & Risk | Recommended Action |
|---|---|---|---|---|
| **`@repo/ui` package (`packages/ui`) + `@repo/eslint-config`** | `0` imports across `apps/*` and `packages/*`; repo uses Tailwind + Biome, not ESLint | Removes dead workspace boilerplate & unused ESLint deps | None (**Low risk**) | Remove cleanly if upstream sync is not needed |
| **`react-grab` (`apps/editor/package.json:62`, root `package.json:70`) & `ultracite` (root `package.json:56`)** | `0` references in source or scripts | Shrinks install & removes stale override | None (**Low risk**) | Safe removal |
| **Root `ai`, `@ai-sdk/openai`, `@ai-sdk/anthropic` (`package.json:39,40,47`)** | Only used by CLI localization helper `scripts/i18n.ts`; `studio-provider.ts` uses `fetch` directly | Clarifies AI dependencies; reduces root `node_modules` | `scripts/i18n.ts` translation command (**Low risk** if moved or documented) | Move/keep strictly in dev script docs or isolate |
| **`still-grain.worker.ts` (`apps/editor/lib/geometry/still-grain.worker.ts`)** | `0` imports; `still-renderer.ts` calls `reduceStillGrain` on main thread | Either eliminate dead worker or wire it up to unblock UI during denoising | `still-renderer.ts` (**Low risk**) | **Wire up** worker for non-blocking denoise, or delete if OffscreenCanvas is undesired |
| **`TabBar` component (`packages/editor/src/components/ui/sidebar/tab-bar.tsx:60-87`)** | Exported but never imported (`EditorLayoutV2` uses `SideMenu`, mobile uses `MobileTabBar`) | Removes unused layout code | `@pascal-app/editor` public export check (**Low-Medium risk**) | Verify external consumers before removing |
| **`formatImperialOutput` (`apps/editor/lib/calc/units.ts`)** | Exported with `0` callers anywhere in repo | Removes dead helper in calculator module | None (**Low risk**) | Safe removal |
| **Unreachable `MODEL_PRICING` tiers (`apps/editor/lib/studio-pricing.ts`)** | Lists `gemini-4-neon`, `2.5-*`, `3.x-*` while `studio-provider.ts:414,597` hard-rejects anything `!== 'gemini-4-hydrogen'` | Prevents false impression that multiple models are enabled | `studio-pricing.test` / future model switches (**Low risk**) | Keep parameterized or document explicitly as inactive presets |
| **Duplicate `computeTriplanarUvs`** (`apps/editor/lib/studio-forms.ts:375` vs `packages/nodes/src/imported-mesh/plain-geometry.ts:12`) | Nearly identical triplanar UV projection helpers in both files | Single shared helper | `@pascal-app/nodes` export boundary (**Low risk**) | Consolidate via `@pascal-app/nodes` export |
| **Unused `reviewed` local flag (`studio-panel.tsx:872, 1134`)** | Assigned `false` then `true` and never read | Dead state cleanup | None (**Low risk**) | Safe removal |
| **`apps/editor` `agentation` static import (`app/layout.tsx:2`)** | Statically imports dev-only package in root server/client layout | Cleaner dev-only dynamic loading matching `react-scan` | Dev diagnostics (`PASCAL_DEV_DIAGNOSTICS=1`, **Low risk**) | Convert to dynamic `import()` inside `enableDevDiagnostics` |
| **Unreachable `SettingsPanel` `'project'` tab (`packages/editor/.../settings-panel/index.tsx:626`) + `v1` sidebar layout (`index.tsx:2258`)** | `SceneLoader` uses `v2` layout and omits `settingsPanelProps` | Reduces bundle/maintenance complexity in `@pascal-app/editor` | Upstream `@pascal-app/editor` compatibility (**Medium risk**) | Leave in upstream package or pass `settingsPanelProps` deliberately |
| **Orphaned Routes (`/import`, `/samples/[id]`, `/api/scenes/[id]/public`)** | Zero internal UI links or callers in `apps/editor` | Cleaner surface if Studio removes upstream scan-app handoffs & sample routes | External tools/links, MCP/tests (`Medium risk` for `/api/scenes/[id]/public` & `/import`) | Audit upstream tests before pruning; keep `/api/health` and `/samples` only if dev benchmarks are used |
| **Unreferenced `packages/geometry-script` & `apps/ifc-converter`** | Never used by Studio runtime or `studio-engine.ts`; `apps/ifc-converter` doubles monorepo `turbo run build` | Faster CI/Vercel builds if skipped/isolated | `@pascal-app/editor` geometry-script runtime plugin & standalone IFC importer (**Medium-High risk**) | Keep filtered (`--filter=editor` in `vercel.json`) rather than deleting unless IFC import is formally retired |
| **Duplicate `withMetricFaceUvs` overwrite bug (`studio-forms.ts`) & `FormParamInspector` `Array Count` `min=1` mismatch (`studio-panel.tsx:383`)** | Overwrites explicit UVs (`mesh.uvs`, loft/sweep UVs); `min=1` vs Zod `min(2)` triggers validation error | Fixes custom mesh texturing & inspector UX | Form compiler & tests (**Low-Medium risk**) | Fix directly after audit approval |

---

## L. Recommended Cleanup & Optimisation Plan *(Pending Approval)*

1. **Safe Cleanup (Zero Behavior Change)**:
   - Remove unused `react-grab`, `ultracite`, unused `reviewed` variable (`studio-panel.tsx`), and dead `formatImperialOutput` (`calc/units.ts`).
   - Fix nested `<ul><li><ul><li>` markup in `studio-projects.tsx:55-60` and update `STUDIO.md` to document the new Vercel/Supabase multi-user mode accurately.
   - *Verification*: `tsc --noEmit`, `bun run --cwd apps/editor test`, `next build`.
2. **Cleanup Requiring Verification**:
   - Remove `@repo/ui` & `@repo/eslint-config` (verify `bun run ci` & workspace scripts), remove unused `/api/scenes/[id]/public` & `/import` / `/samples/[id]` ONLY if external scanners & dev benchmarks (`colosseum-arc`, `rack-hall`) are no longer required, and deduplicate `computeTriplanarUvs`.
   - *Verification*: Full `bun run test` across all packages + manual route smoke tests.
3. **High-Impact Performance Optimisations**:
   - **Move `ClientBootstrap` (`../lib/bootstrap.ts`) out of root `app/layout.tsx` into `/project/[id]` (`SceneLoader`) and `/embed/[id]` (`EmbedViewer`)**: Stops loading `@pascal-app/nodes`, `@pascal-app/viewer`, `@pascal-app/editor`, and 8 plugins on `/login`, `/setup`, `/settings`, and `/`.
   - **Lazy-load `ExportManager` exporters** (`GLTFExporter`, `USDZExporter`, `OBJExporter`, `STLExporter`, `fflate`, `@pascal-app/ifc-converter/export`) on export click instead of at editor mount.
   - **Dynamic-import `agentation`** in `layout.tsx` matching `react-scan`.
   - **Wire `still-grain.worker.ts`** into `still-renderer.ts` (with main-thread fallback) so denoising stays off the UI thread.
   - **Fix `events/route.ts` SSE on Vercel**: disable or increase interval / use client visibility check in serverless Postgres deployments so idle open tabs do not poll Postgres every 250ms.
   - *Verification*: Re-measure `.next/static/chunks` sizes, Lighthouse/Chrome load timings on `/` and `/login`, and Chrome presentation render test.
4. **Functional Bug Fixes to Prioritize Before Production**:
   - **Allow `:spec` in `studio-storage.ts` `restore()`**: Fix project `.studio.json` restore/duplicate failing whenever an architectural plan exists!
   - **Preserve explicit UVs in `studio-forms.ts` (`withMetricFaceUvs`)** when `mesh.uvs` or loft/sweep UVs already exist, and align `FormParamInspector` `Array Count` `min="2"` + add `bendAxis`.
   - **Pass `engineFindings` into `evaluateQualityGates` during `Inspect` mode (`studio-panel.tsx:959`)** and decouple `repairs` counter from truncation/schema retries.
   - **Replace `EditorLayoutMobile` `'ai'` tab check** with `'studio'` and supply mobile icons for `Files` & `Capture`.
5. **High-Risk Removals (Do Not Delete Without Separate Decision)**:
   - Do **not** delete `@pascal-app/geometry-script`, `@pascal-app/mcp`, `@pascal-app/ifc-converter`, `apps/ifc-converter`, or the 8 plugins unless formally decoupling from upstream `pascalorg/editor`. Bundling/filtering via `turbo --filter=editor` already avoids build overhead.
6. **Functionality That Must Be Preserved**:
   - Authoritative `useScene` / `SceneGraph`, `openDetachedScene` + `verify_scene` validation, `studio-forms.ts` parametric definitions (`metadata.studioForm`), deterministic 9-angle `studio-views.ts` zero-inference exports, `still-renderer.ts` PBR fallback chain, strict server-side spending pre-checks (`studio-pricing.ts` + `:countTokens` + `usage.lock`/`pg_advisory_xact_lock`), dual SQLite + Postgres/Supabase storage backends, and `LICENSE`/`ASSETS.md` notices.

---

## M. Recommended Target Structure *(Post-Approved Cleanup)*

- **Keep cleanly**: `apps/editor` (only deployable app, isolated by `--filter=editor`), `@pascal-app/core`, `@pascal-app/editor`, `@pascal-app/viewer`, `@pascal-app/nodes`, `@pascal-app/mcp` (storage + `AGENT_GUIDE`), and `@pascal-app/ifc-converter/export`.
- **Defer initialization cleanly**:
  - Root `app/layout.tsx` loads lightweight chrome + `PascalI18nProvider` only.
  - `/project/[id]` and `/embed/[id]` lazy-bootstrap `@pascal-app/nodes` + plugins; non-essential plugins (`bones`, `pool`, `bath-space`, `streetscape`, `webxr`) load on demand only when enabled on a scene.
  - Presentation (`still-renderer.ts` + `still-grain.worker.ts`) and 3D CAD exporters (`GLTFExporter`, `USDZExporter`, `STL`, `OBJ`, `IFC`, `3MF`, `pdfkit`) load strictly on demand.
- **Unify duplicated & orphaned modules**: Single `computeTriplanarUvs`, clean IndexedDB `:spec` backup/restore parity, and consistent unit test coverage for `apps/editor/lib/calc/*` (`calc/*.ts` currently has **0** dedicated unit tests).

---

## N. Security, Deployment & Verification Status

### Security & Deployment Compatibility Summary
- **Local Desktop (`node scripts/studio.mjs`)**: **Production-ready for local private use**. Loopback-only (`127.0.0.1:3002`), file-locked `.studio-private/`, local SQLite + disk artifacts, and `.gitignore` cleanly exclude `.studio-private/`, `studio-evidence/`, `*.log`, and `.env*`.
- **Docker / Conventional Server (`Dockerfile`, `docker-compose.yml`)**: **Compatible for Pascal editor & `/data` SQLite persistence** with `PASCAL_ADMIN_PASSWORD` or `PASCAL_AUTH=proxy`. However, `studio-provider.ts` still restricts `configure`/`status`/`generate` to loopback unless `password` / `supabase` auth session cookies are active — so `/api/studio` on a public server requires `PASCAL_ADMIN_PASSWORD` or Supabase config.
- **Vercel Serverless + Supabase/Postgres**: **Code-ready in `main` (`0c0a1f2`)**, subject to setting **Root Directory = `apps/editor`** on Vercel and enabling signup/redirect URLs in Supabase. **Caveats**:
  1) Interactive per-project briefs, chats, reference images, and locked-node IDs live in browser IndexedDB (`studio-local`), not in Postgres — projects created in one browser lack attachments/plans on another browser unless restored via `.studio.json`.
  2) `/api/scenes/[id]/events` 250ms SSE polling will hit Vercel function duration caps on idle open tabs (`maxDuration`), causing frequent SSE reconnects.
  3) `print-shell-compiler-manifold-core.ts` has a runtime fallback URL to `cdn.jsdelivr.net` if WASM fails to resolve locally.
- **Licensing & Third-Party Assets (`ASSETS.md`)**: Root code is MIT (`LICENSE`), Poly Haven `.hdr` files are CC0, `studio-mark.svg` & `studio.css` are Studio originals; bundled upstream `public/items/`, `public/material/`, `public/audios/`, and `public/icons/` retain pending upstream licence review notices in `ASSETS.md` and must not be redistributed standalone.

### Verification Status Matrix *(Post-Audit Optimisation Update)*

> **Rollback Tag**: `backup-pre-optimisation` at `bc770d58b22c33f97d692591070672563c750706` (`codex/studio`). Working tree preserves all existing local data and original `C:\prompt-enhancer` (`poc/architectural-engine`).

#### Implemented Post-Audit Corrections & Optimisations
1. **Planner, Quality Gates & Recovery (`apps/editor/lib/studio-plan.ts`, `components/studio-panel.tsx`)**:
   - Fixed `advancePlanTasks()` to validate `options.ok`, prerequisite `dependsOn` satisfaction, explicit `taskId`, `targets` ID overlap, and `run_batch` `subCalls` instead of completing tasks on tool-name match alone.
   - Updated `evaluateQualityGates()` to retain deterministic `verify_scene` findings in `Inspect` mode (`lastFindings` or on-demand `verify_scene` check), expose separated `unresolvedTechnical` and `visualObservations`, flag unfinished non-verify plan tasks under `consistencyIssues`, and avoid equating passing blocking checks with aesthetic beauty.
   - Decoupled retry accounting into separate `transportRetries < 1`, `schemaRetries < 2`, and `visualRepairs < 2` bounds while keeping the 6-stage and per-run USD ceiling guards.
2. **Persistence, `:spec` Backup Parity & Account Scoping (`apps/editor/lib/studio-storage.ts`, `packages/mcp/src/storage/postgres-client.ts`, `apps/editor/app/api/scenes/[id]/studio-meta/route.ts`, `components/studio-projects.tsx`, `components/scene-card.tsx`, `components/scene-loader.tsx`, `components/studio-panel.tsx`)**:
   - Exported `persistedSpecSchema`, `parseRestoreEntries()` (`:spec` and `:chat:<id>:spec` schema-validated whitelisting while rejecting unknown attachment keys), and `studioRootKey(sceneId, ownerId)` (`studio:u:<ownerId>:<sceneId>` for Supabase UUID accounts; `studio:<sceneId>` locally).
   - Added idempotent Postgres table `studio_project_meta` + owner-checked `GET`/`PUT /api/scenes/[id]/studio-meta` sync (no-op `{ backend: 'local' }` on SQLite).
   - Flattened `StudioProjects` markup nesting (`SceneCard` `footer` prop removes nested `<ul><li><ul><li>`).
3. **Route Code-Splitting & Lazy Plugin / Exporter Loading (`apps/editor/app/layout.tsx`, `app/client-bootstrap.tsx`, `components/dev-diagnostics.tsx`, `lib/bootstrap.ts`, `components/scene-loader.tsx`, `components/embed-viewer.tsx`, `app/samples/[id]/sample-client.tsx`, `packages/editor/src/components/editor/export-manager.tsx`, `packages/editor/src/lib/glb-export.ts`)**:
   - Moved `agentation` behind dynamic `DevDiagnostics`, removed global `../lib/bootstrap` import from `client-bootstrap.tsx` cleanly into `/project/[id]` (`SceneLoader`) and `/embed/[id]` (`EmbedViewer`), and switched `client-bootstrap.tsx` & `sample-client.tsx` to `@pascal-app/core/i18n`.
   - Converted the 5 remaining eager plugins (`trees`, `environment`, `bones`, `mint`, `webxr`) into dynamic imports inside `registerPluginDiscoverySources()`, preloading async plugins only when needed by an opened scene graph.
   - Converted `OBJ`, `STL`, `GLB`, `USDZ`, `IFC`, and `3MF` print exporters in `ExportManager` and `GLTFExporter` in `glb-export.ts` to on-demand dynamic `import(...)`.
4. **Custom Geometry UVs, Caching & Inspector Alignment (`apps/editor/lib/studio-forms.ts`, `packages/nodes/src/geometry.ts`, `packages/nodes/src/imported-mesh/plain-geometry.ts`, `components/studio-panel.tsx`)**:
   - Consolidated `computeTriplanarUvs` onto the pure server-safe `@pascal-app/nodes/geometry` subpath (preventing `/api/studio` server routes from pulling client React contexts).
   - Preserved explicit `mesh.uvs` and continuous arc-length `loft`/`sweep` UVs when no CSG booleans are present; added a 32-entry LRU geometry cache inside `compileForm()` keyed strictly by geometry inputs so material-only changes skip CSG/BVH recomputation; aligned `FormParamInspector` (`Array Count` `min="2"` and exposed `Bend Axis` `x`/`y`/`z` across all solid kinds).
5. **Non-Blocking Denoising & Hosted SSE Polling (`apps/editor/lib/geometry/still-grain.ts`, `lib/geometry/still-renderer.ts`, `app/api/scenes/[id]/events/route.ts`, `components/scene-loader.tsx`)**:
   - Implemented chunked yielding `reduceStillGrainAsync()` (`DENOISE_CHUNK_ROWS = 48`) with `AbortSignal` support without Turbopack module-worker build stalls; deleted unused `still-grain.worker.ts`.
   - Made `/api/scenes/[id]/events` runtime-aware (`250ms` locally on SQLite vs `2500ms` polling and `50_000ms` bounded stream lifetime on hosted Postgres/Vercel) and paused client `EventSource` while `document.visibilityState === 'hidden'`.
6. **Conservative Cleanup & Filtered Build (`apps/editor/lib/calc/units.ts`, `packages/editor/src/components/ui/sidebar/tab-bar.tsx`, `apps/editor/package.json`, `package.json`, `scripts/build.ts`)**:
   - Removed unused `formatImperialOutput`, unused `TabBar`, `reviewed` flag, `react-grab`, and `ultracite`; added `scripts/build.ts` (`--filter=editor` when `VERCEL=1`) + `"build:studio"` so Vercel deployments skip standalone `ifc-converter-app`.

#### Before-and-After Chrome Measurements (`next start` on `127.0.0.1:3002`, Headless Chrome)

| Route | Metric | Pre-Optimisation (`bc770d5`) | Post-Optimisation | Measured Delta |
|---|---|---|---|---|
| `/` (Dashboard) | JS files / Transfer / Decoded | `104` / `4587.2 KB` / `14748.9 KB` | `17` / `796.6 KB` / `2734.6 KB` | **-83.7% files / -82.6% JS transfer** |
| `/` (Dashboard) | Total transfer / Load time | `5629.3 KB` / `10,227 ms` | `1847.2 KB` / `3,022 ms` | **-67.2% total / 3.38x faster** |
| `/login` | JS files / Transfer / Load time | `103` / `4582.9 KB` / `4,159 ms` | `17` / `787.4 KB` / `1,505 ms` | **-82.8% JS / 2.76x faster** |
| `/settings` | JS files / Transfer / Load time | `103` / `4581.5 KB` / `3,445 ms` | `15` / `777.7 KB` / `1,429 ms` | **-83.0% JS / 2.41x faster** |
| `/project/[id]` | JS chunks / Transfer / Load time | `113` / `4674.9 KB` / `5,695 ms` | `189` / `4663.8 KB` / `10,382 ms` | Dynamically split chunks (`-11.1 KB` transfer) |

| Capability | Status | Exact Scope & Gaps |
|---|---|---|
| Workspace deps build, `tsc --noEmit`, unit & storage tests, offline transport | **Verified locally after edits** | `6/6` Turbo workspace deps compiled; `tsc --noEmit` (`6144 MB` heap) exited `0`; `43` MCP storage tests, `85` `core/nodes` tests, `171` `apps/editor` unit tests (incl. `studio-plan`, explicit UVs + geometry cache, `:spec` backup validation, `reduceStillGrainAsync`, `calc/units`), `14` `proxy.test.ts`, and `studio-offline.ts` all passed. |
| Production `next build` (`apps/editor` only, Turbopack) | **Verified cleanly** | `87.0s` (`67s` compile, 0 errors, 0 tracing warnings); `.next/static/chunks` `35.82 MB`, `.next/static` `140.56 MB`, 23 app routes (`rootMainFiles` reduced to 4 core runtime/framework scripts). |
| Offline Chrome `:spec` round-trip & lazy `OBJ` export | **Verified in Chrome (`pageErrors: []`)** | Offline `/api/studio` fixture ran `plan_architecture` + `architectural_form`, exported `.studio.json` containing `:spec` (`hasSpecInBackup: true`), restored to a new copy preserving `[data-testid="architectural-plan"]` (`restoredPlanPersisted: true`), and executed on-demand `OBJ` export (`objExported: true`, `zeroAiExportCalls: true`). Single `front` view click did not trigger a PNG download within 25s in this scripted pass (multi-view PNGs previously verified in `gallery-verify`). |
| Repo-wide `i18n:check`, Windows `check:render-bundle`, `@repo/ui` removal | **Unresolved / deferred** | `i18n:check` fails due to upstream catalog differences + Studio copy; `check:render-bundle` hits Windows path escaping in `esbuild`; empty `@repo/ui` / `@repo/eslint-config` left in workspace to avoid `bun.lock` offline drift. |
| Hosted Vercel + live Supabase Postgres / `studio-meta` & GoTrue Auth | **Code-verified / Unverified live** | Mock SQL, unit tests, and build passed; live Vercel (`Root Directory = apps/editor`) and Postgres round-trips await owner approval and deployment. |
| Hardware WebGPU Path Tracing & Live Gemini (`gemini-4-hydrogen`) | **Unverified live** | Headless Chrome uses SwiftShader fallback; paid live Gemini calls remain disabled pending explicit owner approval. |
