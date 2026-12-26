# STUDIO — LIBRECHAT PHASE 2D.2 MULTI-INSTANCE REPORT

## 1. Multi-Instance Verification (`tests/unit/3d-engine/phase2d2-durable-preferences.test.ts`)
- **Multi-instance tested:** Started an isolated PGlite PostgreSQL Supabase server (`tests/mock-supabase/server.mjs`) and connected two independent Supabase clients (`instanceA`, `instanceB`) with `persistSession: false` (zero shared in-memory state).
- **Verified Behaviors:**
  1. Global preference (`Luna 6`) written by `instanceA` is immediately resolved by `instanceB`.
  2. Workspace preference (`Sol 6.2`) overrides Global across instances.
  3. Conversation override (`Opus 5.6`, `high`) overrides Workspace and Global across instances.
  4. Updating to `Sonnet 5.6` on `instanceA` is observed on `instanceB`.
  5. Concurrent updates (`Promise.all` from `instanceA` and `instanceB`) complete cleanly without unique-constraint failures.
  6. Cross-user RLS isolation prevents `other@example.test` from reading or overwriting `studio@example.test` preferences.
- **Multi-instance Cancellation Limitation:** `src/features/librechat-integration/active-generations.ts` holds `AbortController` references in process memory, which works on single-instance Railway Hobby deployments; across multiple horizontally scaled instances, cross-instance abort would require sticky sessions or a shared pub/sub backplane.
