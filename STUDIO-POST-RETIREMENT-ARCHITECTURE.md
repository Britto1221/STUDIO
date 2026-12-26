# STUDIO — POST-RETIREMENT ARCHITECTURE

- **Frontend:** LibreChat (`ghcr.io/danny-avila/librechat:v0.7.7`, `librechat.yaml`, `docker-compose.librechat.yml`).
- **Bridge & Identity:** `src/app/api/librechat/v1/chat/completions/route.ts`, `src/features/librechat-integration/{adapter,identity,proxy,completions-handler}.ts`.
- **OpenRouter Gateway & Continuity:** `src/lib/openrouter/{registry,adapter,continuity}.ts`, `src/lib/chat/system-prompts.ts`.
- **Preserved Studio Intelligence & Artifacts:** `src/lib/3d-engine/*`, `src/features/chat/{store,revisions}.ts`, `/app/projects`, `/app/artifacts`, `/app/artifacts/[id]`, `/app/settings`.
