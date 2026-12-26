# Studio Web Search Validation

**Status:** **Verified live (`live-web-search.test.ts`: `1/1` passed) + Verified synthetic (`web-search-and-architectural.test.ts`: `2/2` passed)**

## Verification
- **Live OpenRouter Web Search ([live-web-search.test.ts](file:///c:/prompt-enhancer/tests/unit/3d-engine/live-web-search.test.ts)):**
  - `LIVE_WEB_SEARCH_OK len=3574 annotations=5` (`12966ms`) using `nvidia/nemotron-3.5-super-vl:free` with `plugins: [{ id: "web", max_results: 5 }]`.
- **Trigger Isolation & Graceful Fallback ([web-search-and-architectural.test.ts](file:///c:/prompt-enhancer/tests/unit/3d-engine/web-search-and-architectural.test.ts)):**
  - Normal architectural prompts return `shouldEnableWebSearch(...) === false` (no unnecessary web search).
  - 5xx errors from the OpenRouter web plugin automatically fall back cleanly without failing the chat request.
