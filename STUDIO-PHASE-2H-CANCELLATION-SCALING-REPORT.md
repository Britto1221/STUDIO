# STUDIO — PHASE 2H CANCELLATION & SCALING READINESS REPORT

## 1. Current Implementation (`src/features/librechat-integration/active-generations.ts`)
- Tracks `AbortController` entries per `(userId, conversationId, generationId)` in process memory (`activeGenerations` `Map`).
- **Single-Instance (Railway Hobby default):** Works reliably for user cancellation, client disconnect (`request.signal`), stale `generationId` rejection, and concurrent users.
- **Multi-Instance / Non-Sticky Routing:** If `POST /api/ask/[endpoint]` streams on Instance A and `POST /api/ask/[endpoint]/abort` lands on Instance B, Instance B's in-memory map will not contain Instance A's `AbortController`.

## 2. Recommended Shared Coordination (Without New Infrastructure)
- Use **sticky sessions** on Railway for single-region streaming, OR coordinate aborts via **Supabase Realtime / PostgreSQL** (e.g., an `active_generations` status row or broadcast channel keyed by `generation_id`) so Instance B marks `aborted = true` and Instance A's stream loop / Realtime listener calls `controller.abort()`.
