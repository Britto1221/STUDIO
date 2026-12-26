# STUDIO — LIBRECHAT DATABASE MIGRATION

- **Strategy:** **Separate Databases with Secure Integration Layer** (Option A).
  - **LibreChat:** MongoDB (conversations, messages, user presets, encrypted BYOK credentials).
  - **Studio:** Supabase PostgreSQL (`projects`, `artifacts`, `revisionMeta`, `DesignRecord`, RLS).
- **Rationale:** Avoids destructive schema merges and preserves Studio's existing Supabase `artifacts` and `save_chat_artifact_reply` RPC.
