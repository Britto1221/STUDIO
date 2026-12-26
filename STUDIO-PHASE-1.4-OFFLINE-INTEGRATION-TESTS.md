# STUDIO — PHASE 1.4 OFFLINE INTEGRATION TESTS
- `tests/unit/3d-engine/phase14-offline-pipeline.test.ts`: End-to-end offline pipeline test (trusted proxy → identity verification → model/effort validation → `CHAT_AGENT_SYSTEM` prepending → `prepareModelContext` → `invokeOpenRouterChat` mock transport).
- `npx vitest run tests/unit/3d-engine`: **24 files, 50 tests passed**.
