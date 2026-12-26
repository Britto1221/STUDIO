# Studio Backend Consolidation Report

## Changes Implemented
1. **AI Usage Accounting Service (`src/lib/openrouter/usage-accounting.ts`):**
   - Added `DEFAULT_FEE_CONFIG` (`openrouterFeeRate = 0.16`, `gstRate = 0.18`).
   - Added `calculateUsageCharges()` computing `total = realCostUsd * 1.16 * 1.18` when provider cost is present, and marking missing provider cost as `"unavailable"` without fabricating values.
   - Added `recordOpenRouterUsage()` with per-`requestId` deduplication, reconciliation for `completed`, `failed`, and `cancelled` requests, and persistence to `public.ai_requests` plus in-memory fallback.
   - Added `getUserUsageSummary()` returning aggregated totals and per-request history.
2. **Usage Endpoint (`src/app/api/librechat-fe/usage/route.ts`):**
   - Added authenticated `GET /api/librechat-fe/usage` returning `getUserUsageSummary(supabase, user.id)`.
3. **Completion Instrumentation (`src/app/api/ask/[endpoint]/route.ts`):**
   - Captured `parsed.usage` (`prompt_tokens`, `completion_tokens`, `cost`) from OpenRouter SSE payloads and recorded usage on completion and cancellation.
