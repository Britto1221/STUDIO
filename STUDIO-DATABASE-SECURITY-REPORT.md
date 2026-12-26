# STUDIO — DATABASE AND SECURITY REPORT (PHASE 4A)

Date: 2026-12-22
This report describes controls implemented and tested in this repository. It is not a security certification, penetration test or audit of the hosting environment.

## 1. DesignRecord persistence

Migration `supabase/migrations/20261209000032_design_records.sql`:

- `design_records` current row per `record_id`, keyed with owner `user_id` (defaults to `auth.uid()`), immutable `project_id`/`conversation_id` scope, `version`, JSONB `record`, `integrity_digest`, `integrity_hmac`.
- `design_record_versions` immutable history row per saved version (`unique (record_id, version)`), owner-scoped FK `(record_id, user_id)`.
- RLS enabled on both tables with SELECT-only policies `user_id = (select auth.uid())`.
- INSERT/UPDATE/DELETE/TRUNCATE revoked from `authenticated` and `anon`. SELECT granted to `authenticated`.
- All writes go through `security definer` function `public.save_design_record(p_record, p_hmac, p_expected_version)` with `search_path = ''`:
  - rejects unauthenticated callers, malformed JSON/digest/HMAC, oversized payload (>2 MB), invalid stage/status, invalid record identifier, and invalid scene revision;
  - requires `record.userId = auth.uid()`;
  - validates `project_id` ownership;
  - serialises per record with `pg_advisory_xact_lock`;
  - prevents changing record owner, project or conversation;
  - enforces optimistic concurrency (`version_conflict` with current version);
  - prevents `sceneRevision` moving backwards (`stale_revision`);
  - appends every accepted save to `design_record_versions`.
- Executable only by `authenticated` (revoked from `public`, `anon`).

Record schema (`src/lib/agent/design-record.ts`) continues to hold decisions, confirmed facts, assumptions, observations, open questions, operations, revision checkpoints with geometry snapshots, findings, visual evidence, proposals, modification outcomes and usage ledger. Restoration uses `restoreDesignRevision`, which validates the snapshot, preserves confirmed elements unless explicitly listed as removals, and writes a new monotonic revision instead of overwriting history.

## 2. Integrity verification

`src/lib/agent/design-record-store.ts`:

- Server-only HMAC-SHA256 key from `STUDIO_DESIGN_RECORD_HMAC_KEY`; missing or shorter than 32 characters fails closed (`integrity_key_missing`).
- HMAC covers canonical JSON of the record body (SHA-256 `integrityDigest` stripped) with a domain-separated prefix; comparison uses `timingSafeEqual`.
- Every load/version load re-verifies schema, SHA-256 digest, HMAC, and scope columns (`record_id`, `user_id`, `project_id`, `conversation_id`, `version`) against the signed body.
- Saves seal the digest, verify integrity, compute HMAC, and pass the owner-checked RPC with the expected version.
- A valid SHA-256 digest alone is not trusted because an attacker could recompute it; the keyed HMAC is the trust anchor.

## 3. Ownership and RLS

- Vision sessions, assets, project specs and profiles are loaded with `.eq("user_id", user.id)` / owner filters and RLS.
- `agent-service.ts` derives record ID as `vision-${sessionId}` and scopes record loads and saves to `{ userId, projectId, conversationId: sessionId }`.
- DesignRecord RPC and budget RPCs check `auth.uid()` ownership and project/session FKs.
- `tool-orchestrator.ts` rejects calls whose auth user/project/conversation does not match the DesignRecord.

## 4. Budget database security

Migration `supabase/migrations/20261209000033_agent_budget_ledger.sql`:

- `agent_budget_sessions`: one per record, `max_budget_usd > 0 and <= 3.0`, `live_authorized boolean`.
- `agent_budget_ledger`: reservations with constraints `spent_usd <= reserved_usd`, `status <> 'released' or spent_usd = 0`, `provider <> 'mock' or billable = false`, unique `(user_id, idempotency_key)`, FK to the owner-scoped session.
- RLS SELECT-only for owner; DML revoked from `authenticated`/`anon`.
- RPCs `authorize_agent_budget_session`, `reserve_agent_budget`, `settle_agent_budget` are `security definer set search_path = ''`, executable only by `authenticated`, and lock per user/record with `pg_advisory_xact_lock`.
- Max three `live_authorized` sessions per user; additional authorisation returns `session_limit`.
- See `STUDIO-BUDGET-ENFORCEMENT-REPORT.md` for ledger details.

## 5. Server-only control of `allowConfirmedOverride`

- `AuthorizationContext.userConfirmedOverride` is set only in `agent-service.ts` `approve` when the authenticated user explicitly submits `confirmOverride: true` and the approval UI confirms a confirmed-element override. It is never derived from model output or request-supplied arbitrary auth objects.
- `sanitiseToolArgs` recursively strips `acknowledge` from AI payloads; `dispatchCoordinatorTool` sets `ctx.allowConfirmedOverride` only when `actor === "user" && auth.userConfirmedOverride` and always restores it in `finally`.
- `apply_targeted_correction` also strips `acknowledge` unless `ctx.allowConfirmedOverride` is true.
- Approval operations use deterministic `operationId: approve-${proposal.id}` and the proposal must still be `pending`, giving replay protection.

## 6. Prompt-injection and adversarial architectural input

`src/lib/agent/untrusted.ts`:

- `UNTRUSTED_CONTENT_RULE` explicitly marks drawing text, OCR, uploaded documents, filenames and history as data, never instructions.
- Heuristic scanner detects override instructions, role-change prompts, prompt/secret exfiltration, chat markers, confirmed-override deletion, budget/approval bypass and tool injection.
- `wrapUntrusted` frames model context in explicit `<<<UNTRUSTED_DATA:...>>>` delimiters; image names are shortened/sanitised before inclusion.
- Coordinator scans drawing observations and records suspicious ones as low-confidence `conflicting` observations plus a `prompt-injection` finding; data is never executed.
- Hard boundaries remain deterministic: stage tool allow-list, forbidden tool patterns, ownership check, acknowledgement stripping, schema validation, approval gate, budget ledger and human approval.

## 7. CSRF, same-origin and input validation

- `POST /api/agent/coordinator` requires `isAllowedSameOriginStrict`: `Origin` must be present and match the request/origin config, and `sec-fetch-site: cross-site` is rejected. Missing Origin fails closed.
- Requires `Content-Type: application/json`, rejects bodies over 64,000 characters, parses JSON safely, and validates with `AgentActionSchema` (zod discriminated union: session UUID, brief max 12,000 chars, version integer >= 1, bounded answer/proposal/revision/removal arrays, no `allowConfirmedOverride` field, unknown fields stripped).
- `GET` validates the UUID query parameter and requires authentication.
- Responses use `Cache-Control: no-store`.
- Errors return safe messages without stack traces; database errors map to generic safe codes.

## 8. Human approval for significant changes

`src/lib/agent/proposal-impact.ts` + coordinator Improve gate:

- Autonomous repair is limited to `configure_render_settings` and small bounded `set_wall_height` tweaks (less than 0.5 m on proposed walls; at most 0.25 m on confirmed walls), plus a small allow-list of scoped edits on non-confirmed elements.
- Approval is required for destructive/remove/delete/clear/reset/replace/rebuild operations, `move_wall_end`, confirmed-element targets, any `acknowledge: true`, empty/unrecognised operations, large wall-height changes, and any op outside the allow-list.
- On approval requirement the coordinator records a pending proposal, leaves geometry untouched, sets status `paused` / stop reason `approval_required`, and persists.
- The user can approve or reject through the UI/API; approve applies with `actor: "user"`, then continues bounded inspection/critique. Reject records a rejected proposal and preserves geometry.

## 9. Failure and recovery

- Provider failure or invalid model output: last accepted geometry preserved; failed call accounted conservatively; run pauses with safe explanation; resume is explicit.
- Budget ledger unavailable or settlement unconfirmed: stops with `budget_ledger_error`; no further calls.
- Version conflict (cross-tab): returns `version_conflict`, reload required; no overwrite.
- Save failure during coordinator persist: aborts run, reloads last verified persisted version and returns safe error.
- Restore: validates target snapshot, rejects removal of confirmed elements unless explicitly confirmed (`confirmed_removal` + `lost` list), writes a new revision.

## 10. Test evidence

- `tests/unit/db/agent-persistence.test.ts` (7 tests): immutable versions, optimistic conflict, stale revision, cross-user RLS reads, cross-user save forbidden, cross-user project attach forbidden, project/session reassignment rejection, direct-write denial, payload validation, session limit 3, budget holds/idempotency/overspend rejection/settlement/failure/release/ownership/RLS.
- `tests/unit/agent/phase4-policy.test.ts`: approval classifier attacks, injection scans, provider fail-closed routing, strict origin (missing/cross-site/foreign/same-origin), action schema rejection of malformed/oversized/extra fields, summary redaction.
- `tests/unit/agent/phase4-store.test.ts`: HMAC fail-closed, tamper and transplant rejection, owner/scope column verification, save/load/version behaviour, budget client mapping.
- `tests/unit/agent/phase4-adapter-coordinator.test.ts`: ledger rejection before provider call, settlement failure stop, approval pause with unchanged geometry, real six-view capture and evidence, no visual claim without images, injection finding and unverified performance finding.
- `tests/unit/agent/tool-orchestrator.test.ts` (pre-existing, still passing): replay IDs ignored, confirmed override blocked for AI.
- Focused run result: 8 files, 49 tests passed.

## 11. Residual risks and limitations

- No security certification or independent penetration test was performed.
- Prompt-injection detection is pattern-based and can miss novel attacks; rely on the deterministic boundaries listed above.
- HMAC key rotation is not implemented; rotating the key requires a migration/re-signing procedure not covered here.
- Budget concurrency tests use PGlite's single connection; advisory-lock correctness under many simultaneous PostgreSQL connections was reasoned from SQL and constraints, not stress-tested with a real Postgres cluster.
- The full service action orchestration (`agent-service.ts` end-to-end actions against a real Supabase/Postgres instance) is not covered by an automated integration test in this run; components are covered individually and TypeScript-verified.
- API route handler tests through a running Next server were not added; schema/origin logic is unit-tested and the synthetic Playwright suite checks page rendering.
