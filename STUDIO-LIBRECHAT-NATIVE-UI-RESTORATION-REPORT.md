# Studio — LibreChat Native UI Restoration Report

## Restored Upstream Components & Minimal Modifications

- **Native Chat & Landing (`Landing.tsx`, `Header.tsx`, `Footer.tsx`, `Markdown.tsx`, `studio-theme.css`):**
  - Removed global light-theme color overrides from `studio-theme.css` so upstream LibreChat light/dark surfaces, typography, spacing, and component dimensions remain intact.
  - Restored `Landing.tsx` native empty-conversation layout, `ConvoIcon`, and `h2` typography, adding dynamic time-of-day + `user.name` personalized greeting.
  - Kept `Header.tsx` native `EndpointsMenu` + `HeaderOptions` + model selector, adding Supabase preference hydration/persistence via `/api/librechat-fe/preferences`.
  - Kept `Markdown.tsx` native message rendering, adding only a non-breaking `<Link>` card for `/app/artifacts/<uuid>` / `/c/artifacts/<uuid>`.
- **Branding (`index.html`, `vite.config.ts`, `Footer.tsx`, `AuthLayout.tsx`, `MobileNav.tsx`, `config/route.ts`):**
  - Title/PWA manifest: `Studio`
  - Footer: `Studio — AI Architectural & 3D Design Workspace`
  - Removed `"LibreChat v0.7.7"`, `"Every AI for Everyone"`, `"Welcome to Studio"`, and `"How can I help you today?"`.
- **Production Safety:**
  - `/app` remains on `LibreChatStudioShell`.
