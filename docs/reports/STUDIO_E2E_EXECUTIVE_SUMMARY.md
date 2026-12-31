# Studio — E2E Visual Certification Executive Summary

Date: 2026-12-31  
Verdict: **CONDITIONAL PASS** (Local isolated stack; hosted staging verification pending)

- **31 routes discovered** across public auth, native LibreChat (`/app` → `/librechat-app/`), Studio modules (`Projects`, `Measure`, `References`, `Artifacts`, `Creations`, `Memory`, `Search`, `Settings`, `Vision`, `Architecture Lab`), and `/admin` Personal Control Centre.
- **31 real Chromium screenshots + 17.3 MB `.webm` recording** saved under `docs/reports/evidence/studio-e2e/`.
- **Live `$0` Free-Tier AI verified**: `nvidia/nemotron-3-ultra-550b-a55b:free` returned HTTP `200 stop` in `2,000ms` (`184` tokens, `$0` cost) with expressive Studio voice and exact `8m` conversation-scoped courtyard fact.
- **3D Engine verified honestly**: Offline Three.js WebGL renders cleanly (`Contemporary Residence`, `31` meshes, lighting & camera presets) and is classified honestly as **deterministic procedural geometry driven by brief parser (A/C)**, not BIM/CAD.
- **Top remaining items**:
  1. Hosted Supabase migration `20261231000045` & `STUDIO_ADMIN_EMAIL`/`STUDIO_ADMIN_PASSWORD` provisioning.
  2. Cold-load mobile check on `/librechat-app/` against `next start` (blank frame at `1.5s` in dev mode).

Full report: `docs/reports/STUDIO_FULL_E2E_VISUAL_CERTIFICATION.md`
