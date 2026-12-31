# Studio — Full Application E2E, Live Chat, 3D Generation & Visual Certification

Date: 2026-12-31  
Branch / HEAD: `poc/architectural-engine` @ `e17d230` (dirty working tree preserved)  
Environment Tested: **LOCAL** (`http://localhost:3000` `next dev --webpack` + isolated PGlite mock Supabase `:54329`)  
Final Verdict: **CONDITIONAL PASS**

> **Honesty notice**: Because no Vercel CLI or confirmed staging URL is available in this environment, every browser screenshot, `.webm` video, and database check in this report is from the **isolated local stack**. Hosted production/staging behaviour is not fabricated.

---

## 1. Discovered Application Routes (31 Total)

```
/                                 /app/measure/[calculator]
/about                            /app/memory
/admin                            /app/projects
/admin/login                      /app/projects/[id]
/app                              /app/projects/[id]/feedback
/app/architecture-lab             /app/projects/[id]/files
/app/archived                     /app/projects/[id]/notes
/app/artifacts                    /app/projects/[id]/specifications
/app/artifacts/[id]               /app/references
/app/creations                    /app/search
/app/creations/[id]/sheet         /app/settings
/app/measure                      /app/vision
/embed/artifacts/[id]             /app/vision/[sessionId]
/librechat-preview                /login
/privacy                          /reset-password
/terms
```

---

## 2. Page-by-Page Status Summary

| Area | Route(s) | Status | Visual / Functional Evidence |
|---|---|---|---|
| Public / Auth | `/`, `/login`, `/about`, `/privacy`, `/terms` | **PASS** | `01-authentication/login-1440.png`, `02-dashboard/{landing,about,privacy,terms}-1440.png` |
| Native LibreChat | `/app` → `/librechat-app/` | **PARTIAL** | Desktop showed skeleton transition (`03-chat/librechat-app-1440.png`); mobile 390px rendered blank white w/ React Query devtools icon after 1.5s wait (`11-mobile/librechat-mobile-390.png`) — flagged P1/P2 for cold-load & splash verification |
| Workspace / Projects | `/app/projects` | **PASS** | Clean warm-ivory layout, blank + starter workflow actions (`08-workspace/projects-1440.png`, `11-mobile/projects-mobile-390.png`) |
| Measure | `/app/measure`, `/app/measure/[calculator]` | **PASS** | **21 real architectural calculators** rendered across 7 categories + detail view (`07-measure/measure-1440.png`, `calculator-detail-1440.png`) |
| References | `/app/references` | **PASS** | Semantic BIM Modelling Rules + 11 Typological Reference Blueprints (`02-dashboard/references-1440.png`) |
| Artifacts / Creations | `/app/artifacts`, `/app/creations` | **PASS** | Clean empty-state views (`04-artifact-cards/{artifacts,creations}-1440.png`) |
| Memory / Search | `/app/memory`, `/app/search` | **PASS** | Rendered cleanly (`02-dashboard/{memory,search}-1440.png`) |
| Control Centre (`/admin`) | `/admin/login`, all 8 sections | **PASS** | 10 full screenshots copied to `10-admin/`; env-var auth, `8/8` unauth `401`s, atomic PostgreSQL RPC proof, masked `6/6` providers, `$0` local benchmark |

---

## 3. Live Free-Tier AI Verification (`$0` Cost)

- **Provider / Model**: OpenRouter `nvidia/nemotron-3-ultra-550b-a55b:free`
- **HTTP Status / Finish**: `200` / `stop`
- **Latency**: **`2,000ms`**
- **Prompt / Completion / Reasoning / Total Tokens**: `105` / `79` / `49` / `184`
- **Cost**: **`$0`**
- **Visible Response**: `"Your courtyard struts a confident 8 meters wide—just enough room for drama, daylight, and the occasional impromptu critique circle."`
- Confirmed expressive Studio personality + exact conversation-scoped `8m` courtyard fact.

---

## 4. 3D Architectural Generation Results

- **Runtime Tested**: `public/artifacts/universal-studio-3d.html` (offline Three.js WebGL, zero external CDN).
- **Honest Classification**: **A / C — Deterministic procedural Three.js geometry driven by brief parser** (NOT raw LLM-authored BIM/CAD meshes).
- **Evidence**: `06-3d-generation/01-residence-perspective.png` rendered cleanly (`Contemporary Residence · 2F · 16×12m · concrete/timber · 31 meshes`, live brief input + `Generate 3D`, Dawn/Daylight/Night lighting, Isometric/Front/Rear/Side/Aerial/Rotate controls).
- **Gap Observed**: Typology switcher in `universal-studio-3d.html` uses brief input submission rather than separate `Office`/`Mosque`/`Stadium` buttons, so the automated button-click captures produced identical Residence frames (`213,872` bytes each).

---

## 5. Responsive Audit

| Viewport | Tested Page | Result |
|---|---|---|
| `1440×900` (Desktop) | All major routes + `/admin` | **PASS** — clean hierarchy, no horizontal overflow |
| `390×844` (Mobile) | `/app/projects` | **PASS** — crisp mobile header & bottom tab bar (`Chat` / `Projects` / `Artifacts`) |
| `390×844` (Mobile) | `/admin` | **PASS** — clean single-column layout + drawer (`10-admin/admin-09-mobile.png`) |
| `390×844` (Mobile) | `/librechat-app/` | **PARTIAL (P2)** — blank white screen at 1.5s capture (`11-mobile/librechat-mobile-390.png`) |

---

## 6. Evidence Inventory (`docs/reports/evidence/studio-e2e/`)

- **Screenshots**: **31 PNG files** across `01-authentication/`, `02-dashboard/`, `03-chat/`, `04-artifact-cards/`, `06-3d-generation/`, `07-measure/`, `08-workspace/`, `10-admin/`, `11-mobile/`.
- **Recordings**: `videos/page@14812b1b576f9d841a968327809f94b2.webm` (**17.3 MB** full browser tour).

---

## 7. P0–P3 Issue Register

| Severity | Area | Finding | Suggested Fix |
|---|---|---|---|
| **P1 (Hosted Blocker)** | Deployment / Supabase | `qrksfwhwrwfcmxjfakiu.supabase.co` cannot be positively confirmed as staging; `supabase` CLI & `vercel` CLI absent; migration `20261231000045` not applied remotely | Confirm target project, provision `STUDIO_ADMIN_EMAIL`/`STUDIO_ADMIN_PASSWORD`, run `supabase db push` |
| **P2** | Mobile LibreChat (`/librechat-app/`) | Blank white frame at `1.5s` after `domcontentloaded` (`librechat-mobile-390.png`) | Add splash/loading fallback and verify cold-load SPA bootstrap on production build (`next start`) |
| **P2** | Universal 3D Engine | Deterministic procedural geometry (not raw AI-authored BIM/CAD); brief-input UI lacks quick typology buttons | Optionally add typology quick-select pills alongside natural-language brief input |
| **P3** | Dev Overlay | Next.js dev `N` indicator overlaps bottom-left avatar in `measure-1440.png` and `projects-mobile-390.png` | Dev-mode only (automatically absent in production builds) |

---

## 8. Final Certification Verdict

**CONDITIONAL PASS** — Core Studio modules (Projects, Measure 21 calculators, References, `/admin` Control Centre with atomic PostgreSQL RPCs, env-var auth, masked providers, live `$0` free-tier AI chat, and offline Three.js WebGL Residence rendering) are genuinely working with real browser evidence. Remaining items before full production sign-off are the mobile `/librechat-app/` cold-load check on `next start` and hosted Supabase/Vercel staging verification.
