# Studio — Mobile Responsiveness Report

## Mobile-First Presentation Layout (`390 × 844`) & Desktop Adaptation (`1280 × 800`)

Verified in Chromium Playwright (`tests/e2e/architectural-presentation.spec.ts`) at both `390 × 844` (mobile) and `1280 × 800` (desktop):

- **Zero Horizontal Overflow:** `document.documentElement.scrollWidth - document.documentElement.clientWidth <= 1` verified on mobile and desktop.
- **Safe-Area & Touch Targets:** `ArtifactPresentation` applies `overflow-x-hidden` and `pb-[max(1.25rem,env(safe-area-inset-bottom))]`, with `min-h-[36px]` view tab buttons and `min-h-[32px]` viewport controls.
- **Visual Hierarchy:** Compact editorial header and revision pills at top, large central model canvas (`min-h-[340px]` mobile / `min-h-[420px]` desktop), active view badge, 6-view tab bar, and `Details` button at bottom.
- **Captured Screenshots (`test-results/architectural-presentation/`):**
  - Mobile: `mobile-3d-v2.png`, `mobile-front.png`, `mobile-side.png`, `mobile-plan.png`, `mobile-section.png`, `mobile-rooms.png`, `mobile-details.png`
  - Desktop: `desktop-3d-v2.png`, `desktop-3d-v1.png`, `desktop-front.png`, `desktop-side.png`, `desktop-plan.png`, `desktop-section.png`, `desktop-rooms.png`, `desktop-details.png`
