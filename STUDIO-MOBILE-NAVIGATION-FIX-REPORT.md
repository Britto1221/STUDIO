# Studio — Mobile Navigation Fix Report

## Root Cause of Mobile Overlap

In `vendor/librechat/client/src/components/Nav/Nav.tsx`:
1. On initial mount or when resizing from desktop (`navVisible: true` persisted in `localStorage`) to mobile (`isSmallScreen === true`), the previous `if (savedNavVisible === null) toggleNavVisible()` did not close the drawer because `navVisible` was already stored as `true`.
2. The drawer container (`[data-testid="nav"]`) also had `active` hardcoded in its `className` and lacked `pointerEvents: 'none'` / `aria-hidden` synchronization when closed.

## Fix Implemented

- **`vendor/librechat/client/src/components/Nav/Nav.tsx`:**
  - Automatically sets `setNavVisible(false)` and `localStorage.setItem('navVisible', 'false')` when `isSmallScreen` is active.
  - Applies `.active` class conditionally (`navVisible && 'active'`) and sets `aria-hidden={!navVisible}` and `pointerEvents: navVisible ? 'auto' : 'none'`.
- **`vendor/librechat/client/src/routes/StudioPages.tsx`:**
  - Added `min-w-0 overflow-x-hidden` and `dark:bg-gray-800 dark:text-gray-100` to page containers so narrow mobile (`390×844`), tablet (`768×1024`), and dark-theme views never clip or overlap.

## Verification
Verified in Playwright (`tests/e2e/librechat-unified-ui.spec.ts`):
- On mobile `/c/new`, `[data-testid="nav"]` has `aria-hidden="true"` and horizontal overflow is `<= 1px`.
- Opening via `[data-testid="mobile-header-new-chat-button"]` sets `aria-hidden="false"`, clicking `Projects` navigates to `/c/projects` and auto-closes the drawer (`aria-hidden="true"`), and the `Projects` heading bounding box starts cleanly inside the viewport with zero overlap (`mobile-projects.png`).
