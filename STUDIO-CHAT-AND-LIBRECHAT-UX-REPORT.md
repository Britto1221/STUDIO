# STUDIO — CHAT AND LIBRECHAT UX REPORT

## 1. Upstream LibreChat `v0.7.7` Integration UX
- **Verified:** New conversation (`/c/new`), Enter submission, progressive SSE rendering (`created` -> `message` -> `final`), reload history restoration, conversation rename, conversation switching, model selector (`Luna 6`, `Sol 6.2`, `Sonnet 5.6`, `Opus 5.6`, `Haiku 5.6`), and responsive desktop/laptop/tablet/mobile layouts.
- **Note:** At `768px` tablet width (`07-librechat-tablet-768.png`), upstream LibreChat collapses the sidebar to its native compact strip with zero horizontal overflow.
- **Unit-tested cancellation:** Generation-scoped `AbortController` stops streaming and prevents false assistant persistence (`phase2d1-hardening.test.ts`).
