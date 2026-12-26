# Studio Security Remediation Status — Phase 3A

Date: 2026-12-22  
Reference Assessment: [STUDIO-AGENT-SECURITY-ASSESSMENT.md](file:///c:/prompt-enhancer/STUDIO-AGENT-SECURITY-ASSESSMENT.md)

> [!IMPORTANT]
> **This report does not certify Studio as secure.** It tracks source-verified status for each priority finding from the security assessment.

| # | Area | Status | Evidence & Notes |
| --- | --- | --- | --- |
| 1 | Atomic server-side USD budget reservations | **Open (App-layer mitigated, DB-layer open)** | `src/lib/agent/budget.ts` enforces `$3.00` per-session pre-flight reservation/settlement in code (`tests/unit/agent/budget.test.ts` 5/5). Active DB migration `supabase/migrations/20261207000030_ai_usage_metering.sql` has no USD cap; concurrent tabs require a new atomic Postgres RPC before live autonomous deployment. |
| 2 | Safe handling of `acknowledge` in architectural operations | **Resolved (Defense-in-Depth)** | `chat/route.ts:384-391` strips `acknowledge`; Vision edit calls `sanitisePlan()`; `src/lib/agent/tool-orchestrator.ts` recursively strips `acknowledge` (and prototype keys); **Phase 3A added server-only `allowConfirmedOverride?: boolean` inside `src/lib/vision/tools.ts`** so direct callers of `executeArchitecturalTool("apply_targeted_correction", ...)` also strip `acknowledge` by default. |
| 3 | Authenticated `DesignRecord` persistence | **Partially Resolved** | `parseDesignRecord()` and `dispatchCoordinatorTool()` enforce `userId`, `projectId`, and `conversationId` matching (`tests/unit/agent/design-record.test.ts`, `tool-orchestrator.test.ts`). DB-backed `design_records` table with RLS is not yet created (not wired to HTTP routes). |
| 4 | HMAC / trusted DB-backed integrity | **Partially Resolved** | `DesignRecord` carries SHA-256 `integrityDigest` over `canonicalJson(body)` verified on parse/serialize. Detects corruption and accidental modification; server-side HMAC or Postgres row persistence is still required before exposing over HTTP. |
| 5 | Prompt injection protection (uploaded drawings & OCR) | **Partially Resolved** | System prompts mark image text untrusted; coordinator enforces strict stage allow-lists, Zod output validation, `acknowledge` stripping, read-only monument checks, and deterministic geometry validation. Soft injection affecting *valid* proposed edits on non-confirmed elements remains a residual risk mitigated by human review. |
| 6 | Cross-user & cross-project isolation | **Resolved (DB & Coordinator verified offline)** | DB RPCs filter by `auth.uid()` (`tests/unit/db/rls.test.ts` 12/12); `chat/route.ts:144-146` rejects mismatched `projectId`; `DesignRecord` and `tool-orchestrator` reject cross-user/project calls. |
| 7 | Cross-turn operation replay prevention | **Partially Resolved** | `DesignRecord.operations` deduplicates accepted `operationId` values across turns (`duplicate_ignored`); `reserve_chat_request` deduplicates in-flight calls via `attempt_id` (`20261208000031_rpc_idempotency.sql`). DB-backed cross-turn `operationId` persistence pending HTTP integration. |
| 8 | CSRF & same-origin protections | **Partially Resolved** | `src/app/api/chat/route.ts`, `src/app/api/conversations/route.ts`, and Vision routes enforce `isAllowedSameOrigin()`. Missing `Origin` header returns `true` (`src/lib/security/origin.ts:4`) relying on `sec-fetch-site !== "cross-site"`. |
| 9 | Human approval before significant / destructive edits | **Resolved (Model-level enforcement)** | `refuseAnyConfirmed` (`src/lib/model/operations.ts:603`) and `preserveConfirmed` (`src/lib/model/canonical.ts`) block removal/modification of confirmed/observed elements; `allowConfirmedOverride` defaults to `false` in `tools.ts` and `tool-orchestrator.ts`. |
| 10 | Safe failure & recovery behaviour | **Resolved (Verified offline)** | Coordinator persists accepted revisions before requesting further AI interpretation, retains conservative budget reservations on failed/missing-usage calls, and preserves previous `Geometry` revisions on any tool failure, malformed AI response, or provider error. |

## Additional Security Checks Completed in Phase 3A

- `npm audit`: **0 vulnerabilities** (`info: 0, low: 0, moderate: 0, high: 0, critical: 0`).
- `dangerouslySetInnerHTML` audit (3 sites): static theme script in `layout.tsx`, escaped calculator SVGs (`src/lib/calc/svg.ts`).
- `new Function` audit (2 hits): both inside `opencv-browser-loader.cjs` build-time patch loader removing `new Function` from OpenCV.
- API key exposure: no `NEXT_PUBLIC_*` provider secrets found.
- Arbitrary code execution: no `child_process`, `eval`, or shell execution in `src/`.
