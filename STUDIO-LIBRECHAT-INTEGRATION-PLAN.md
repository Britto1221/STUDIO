# STUDIO — LIBRECHAT INTEGRATION PLAN

1. **Stage 1 (Audit):** Completed (`STUDIO-LIBRECHAT-ARCHITECTURE-AUDIT.md`).
2. **Stage 2 (Isolated LibreChat):** Deploy upstream LibreChat container with `librechat.yaml` custom endpoint pointing to Studio's integration service.
3. **Stage 3 (Auth & BYOK):** Map LibreChat user IDs to Studio Supabase user IDs via signed server-side token; keep BYOK keys encrypted inside LibreChat's credential vault.
4. **Stage 4 (Backend Bridge):** `src/features/librechat-integration/adapter.ts` (`routeLibreChatToStudio()`) routes creation/modification requests to Studio's coordinator and returns `/app/artifacts/[id]` links.
5. **Stage 5–9 (Cutover):** Verify inline artifact cards, project context, and acceptance tests before retiring Studio's custom chat UI.
