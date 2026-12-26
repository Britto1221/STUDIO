# STUDIO — LIBRECHAT ACCEPTANCE REPORT

| Capability | Status | Evidence |
|---|---|---|
| Studio-LibreChat bridge adapter | `VERIFIED` | `src/features/librechat-integration/adapter.ts` + `tests/unit/3d-engine/librechat-integration.test.ts` |
| Upstream LibreChat container & MongoDB | `BLOCKED` | Upstream LibreChat runtime/MongoDB not provisioned in this workspace |
| Live Anthropic BYOK execution | `BLOCKED` | `ANTHROPIC_API_KEY` not configured in environment |
| Studio 3D & Artifact backend | `VERIFIED` | `npx vitest run tests/unit/3d-engine` (19 files, 39 tests passed) |
