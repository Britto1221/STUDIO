# Studio — LibreChat Reference Video Analysis

## Reference Recording Availability

- Checked `C:\mnt\data\68678.mp4`, WSL2 `/mnt/data/68678.mp4`, `c:\prompt-enhancer`, `Downloads`, `Desktop`, and `.user_uploaded`: **file not found** in this environment.
- Because the external recording file was absent, direct frame extraction from `/mnt/data/68678.mp4` could not be performed.

## Upstream & Specification Baseline Used

- Inspected pinned upstream LibreChat v0.7.7 source (`vendor/librechat/`, commit `4d04904af36734f3e6703cfb61c183929f9de560`):
  - `Landing.tsx`, `Header.tsx`, `EndpointsMenu.tsx`, `Footer.tsx`, `Nav.tsx`, `MobileNav.tsx`, `Root.tsx`, `mobile.css`, `style.css`, `index.html`, `vite.config.ts`.
- Verified behavioral specifications from the prompt:
  - Time-aware personalized greeting (`Good morning|afternoon|evening, <DisplayName>`).
  - Native provider dropdown (`combobox "LLM Endpoint Menu"`) and model selector (`button "Select Model"`).
  - Native message composer (attachment button, textarea, microphone, send button).
  - Native mobile hamburger drawer (`max-width: 767px`) with clean close state and Studio destinations.
