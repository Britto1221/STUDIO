# Studio AI Usage Accounting Validation

**Status:** **Verified offline (Real PGlite Postgres + RLS + unit tests) / Remote migration push pending credentials**

## Formula & Precision
- `OpenRouter fee = C × 0.16` (configured Studio policy rate; supports `allocateCreditPurchaseFee()` when transaction fee data is available)
- `Subtotal = C × 1.16`
- `GST = Subtotal × 0.18`
- `Final user amount = C × 1.16 × 1.18` (unrounded arithmetic internally, rounded to 6 decimals via `round6` only at settlement/storage)
- Verified `$5.000 -> $0.800 fee -> $5.800 subtotal -> $1.044 GST -> $6.844 final` in `usage-accounting.test.ts`.
- Verified `request_id` deduplication, `pending -> cancelled`/`failed` reconciliation, `"unavailable"` missing cost handling, restart survival, two-instance safety, and RLS isolation in `phase2-persistent-usage-postgres.test.ts` (`EXIT_PG_USAGE=0`).
- Verified Settings UI `[data-testid="ai-usage-dashboard"]` in `studio-simplified-scope.spec.ts` (`EXIT_PW_SIMPLIFIED=0`).
