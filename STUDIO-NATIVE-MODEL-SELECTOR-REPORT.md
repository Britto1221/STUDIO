# Studio — Native Model Selector Report

## Native Provider & Model Dropdowns

- Preserved LibreChat's native `EndpointsMenu` (`combobox "LLM Endpoint Menu"`) and model selector (`button "Select Model"`) in `vendor/librechat/client/src/components/Chat/Header.tsx`.
- Connected `Header.tsx` to Studio's existing `/api/librechat-fe/preferences` (`GET` & `POST`) so:
  - Initial load hydrates the active model from Studio's Supabase `model_preferences` (`Conversation > Workspace > Global default`).
  - Selecting a model (`Luna 6`, `Sol 6.2`, `Sonnet 5.6`, `Opus 5.6`, `Haiku 5.6`, etc.) persists to Supabase and survives page reload.
  - No API keys are exposed and no duplicate preference store was created.

## Verification
Verified in Playwright (`tests/e2e/librechat-reference-video.spec.ts`):
- Opened `combobox "LLM Endpoint Menu"` (`desktop-1440-provider-open.png`).
- Opened `button "Select Model"` (`desktop-1440-model-open.png`), selected `Opus 5.6`, and verified `Opus 5.6` remained selected across subsequent page navigations/reloads (`mobile-390-drawer-closed.png`).
