# STUDIO — PHASE 2.12: REAL CHAT INTEGRATION & DATABASE ACCEPTANCE

## 1. Phase 8 Acceptance Table

| Capability | Status | Evidence |
|---|---|---|
| Actual `/api/chat` execution | `BLOCKED` | `src/app/api/chat/route.ts` wired to `claudeGenerateWithTools()` + `saveChatArtifactReply()`, live execution blocked by missing `ANTHROPIC_API_KEY` |
| Deterministic provider integration | `PARTIALLY VERIFIED` | Offline `ScenePlan` + `critiqueRenderedSceneWithClaude()` mocked/offline tests pass (`tests/unit/3d-engine/semantic-critique.test.ts`, `phase21-workflow-verification.test.ts`) |
| Independent artifact creation | `VERIFIED` | `saveChatArtifactReply()` without `targetArtifactId` + `tests/unit/3d-engine/phase28-revision-intent.test.ts` |
| Explicit artifact modification | `VERIFIED` | `saveChatArtifactReply()` with `targetArtifactId` + `tests/unit/3d-engine/phase28-revision-intent.test.ts` |
| Ambiguous target clarification | `PARTIALLY VERIFIED` | Missing `targetArtifactId` never mutates another artifact; live multi-turn clarification blocked by missing `ANTHROPIC_API_KEY` |
| Invalid target rejection | `PARTIALLY VERIFIED` | `getArtifact()` returns `null` for unknown IDs; `UUID_RE` guard in `/app/artifacts/[id]` |
| Revision lineage | `VERIFIED` | `revisionMeta` (`logicalArtifactId`, `revisionNumber`, `parentRevisionId`) + `tests/unit/3d-engine/phase26-consecutive-revisions.test.ts` |
| Real database persistence | `PARTIALLY VERIFIED` | `saveChatArtifactReply()` + `artifacts` table wired; offline tests verified |
| Persistence after reload | `VERIFIED` | `tests/e2e/phase43-workspace-3d.spec.ts` + `SceneManifest` JSON round-trip |
| Parallel database writes | `PARTIALLY VERIFIED` | `save_chat_artifact_reply` RPC + `rpcWithTransientRetry` wired; no parallel DB stress test executed |
| Retry/idempotency | `PARTIALLY VERIFIED` | `rpcWithTransientRetry` in `src/features/chat/store.ts` |
| Historical payload integrity | `VERIFIED` | `tests/unit/3d-engine/phase26-consecutive-revisions.test.ts` + `filterRevisionsForArtifact()` |
| User isolation | `VERIFIED` | `requireUser()` + `isAllowedSameOrigin()` in `/api/chat` and `/app/*` |
| Desktop workflow | `VERIFIED` | `tests/e2e/phase24-mobile-nav.spec.ts` (`desktop`), `phase43-workspace-3d.spec.ts`, `phase44-ai-to-3d.spec.ts` |
| Mobile workflow | `VERIFIED` | `tests/e2e/phase24-mobile-nav.spec.ts` (`mobile`, 3-item bottom nav + `/app/artifacts` + `/app/search`) |
| Live Claude provider | `BLOCKED` | `ANTHROPIC_API_KEY` not configured in environment; Luna remains test-only |

---

## 2. Verification Baseline
- `npx tsc --noEmit`: `EXIT_TSC=0`
- `npx eslint`: `EXIT_ESLINT=0`
- `npx vitest run tests/unit/3d-engine`: `EXIT_VITEST=0` (**18 test files passed, 36 tests passed**)
- `npx playwright test tests/e2e/phase24-mobile-nav.spec.ts --project=desktop --project=mobile`: `EXIT_PW=0` (**2 passed**)
