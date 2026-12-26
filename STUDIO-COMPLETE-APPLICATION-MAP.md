# STUDIO — COMPLETE APPLICATION MAP

## 1. Architecture Diagram
```mermaid
flowchart TD
  Root["src/app/layout.tsx"] --> Public["Public Routes (/, /about, /privacy, /terms, /login, /reset-password)"]
  Root --> AuthCb["/auth/callback"]
  Root --> AppShell["/app/layout.tsx (AppShell + requireUser)"]
  AppShell --> Home["/app (ChatWorkspace + UnifiedObject3DViewer)"]
  AppShell --> Measure["/app/measure & /app/measure/[calculator]"]
  AppShell --> Projects["/app/projects & /app/projects/[id]/*"]
  AppShell --> Vision["/app/vision & /app/vision/[sessionId]"]
  AppShell --> Creations["/app/creations & /app/creations/[id]/sheet"]
  AppShell --> References["/app/references"]
  AppShell --> ArchLab["/app/architecture-lab"]
  AppShell --> Settings["/app/settings"]
```

## 2. Complete Route Inventory (`src/app/`)
- **Public:** `/`, `/about`, `/privacy`, `/terms`, `/login`, `/reset-password`, `/auth/callback`
- **Authenticated (`src/app/app/layout.tsx`):**
  - `/app` (`src/app/app/page.tsx`) — Home (`ChatWorkspace` + embedded `UnifiedObject3DViewer`)
  - `/app/measure`, `/app/measure/[calculator]` — Measure calculators
  - `/app/projects`, `/app/projects/[id]`, `/app/projects/[id]/files`, `/app/projects/[id]/notes`, `/app/projects/[id]/specifications`, `/app/projects/[id]/feedback` — Project Workspace
  - `/app/vision`, `/app/vision/[sessionId]` — Vision Workspace
  - `/app/creations`, `/app/creations/[id]/sheet` — Creations & presentation sheets
  - `/app/references` — Reference library
  - `/app/architecture-lab` — Experimental architecture lab
  - `/app/settings` — Settings (`ClaudeConfigPanel`)
- **API Routes (`src/app/api/`):** `/api/health`, `/api/chat`, `/api/conversations`, `/api/account/export`, `/api/agent/coordinator`, `/api/vision/{analyze,edit,refine,resolve,verify}`.

## 3. Navigation Hierarchy (`src/components/shell/nav.ts`)
- Primary `NAV`: `Home` (`/app`), `Measure` (`/app/measure`), `Workspace` (`/app/projects`), `Vision` (`/app/vision`)
- Footer `SETTINGS_NAV`: `Settings` (`/app/settings`)
- Unlisted in `NAV`: `/app/creations`, `/app/references`, `/app/architecture-lab`
