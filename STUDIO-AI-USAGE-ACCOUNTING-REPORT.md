# Studio AI Usage Accounting Report

## Pricing Formula & Rules
- **Formula:** `finalUserAmountUsd = realCostUsd * (1 + openrouterFeeRate) * (1 + gstRate)` with default rates `openrouterFeeRate = 0.16` (16%) and `gstRate = 0.18` (18%).
- **Missing Cost Handling:** When OpenRouter does not return `usage.cost`, `costStatus` is recorded as `"unavailable"` and `realCostUsd` is never fabricated.
- **Deduplication & Reconciliation:** `recordOpenRouterUsage()` deduplicates by `requestId` and reconciles `completed`, `failed`, and `cancelled` request outcomes.
- **UI Exposure:** `StudioSettingsPage` in `vendor/librechat/client/src/routes/StudioPages.tsx` fetches `GET /api/librechat-fe/usage` and renders `[data-testid="ai-usage-dashboard"]` showing `Input / Output Tokens`, `Provider Cost`, `OpenRouter Fee (16%)`, `GST (18%)`, `Final User Amount`, `Requests (Unpriced)`, and `Usage History`.

## Unit Verification
- `tests/unit/3d-engine/usage-accounting.test.ts` (2 tests): verified `1.16 * 1.18` calculation, `"unavailable"` handling for missing provider cost, `requestId` deduplication, and `cancelled` request reconciliation.
