# STUDIO — PHASE 1.4 OPENROUTER ADAPTER
- **Decision:** **`GO`** (Offline Injected Transport)
- Added `invokeOpenRouterChat()` in `src/lib/openrouter/adapter.ts` with injectable `fetcher`, `reasoning: { effort }`, `AbortSignal` cancellation, and server-side `OPENROUTER_API_KEY` enforcement.
- Wired into `handleLibreChatCompletions()` in `src/features/librechat-integration/completions-handler.ts`.
