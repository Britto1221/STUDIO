# Studio — Native UI Preservation Report

## Preserved Upstream LibreChat v0.7.7 Components

- **Native Chat Layout & Theme:** Restored `vendor/librechat/client/src/studio-theme.css` to non-intrusive Studio token definitions (`--studio-bg`, `--studio-accent`, `.studio-serif`) without overriding LibreChat's native `--presentation`, `--surface-primary`, `--surface-secondary`, or dark/light theme variables.
- **Preserved Upstream Features:**
  - Chat conversation view (`ChatRoute`), message rendering, `Markdown.tsx` (with only a non-breaking `Link` card enhancement for `/app/artifacts/<uuid>` and `/c/artifacts/<uuid>`).
  - Message composer, attachment upload button, microphone button, stop/cancel generation, edit, copy, regenerate, and branching controls.
  - Native endpoint & model selector (`OpenAI` / `Luna 6` / `Sonnet 5.6` / `Opus 5.6` / etc.).
  - Native collapsible desktop sidebar (`Nav.tsx` + `NavToggle`) and `Conversations` history list.
  - Native mobile header (`MobileNav.tsx`) and responsive slide-out drawer (`Nav` + `#mobile-nav-mask-toggle`), removing any custom bottom bar overlay.
  - Native `Search` route (`/search`) and `AccountSettings` profile/logout popover.
