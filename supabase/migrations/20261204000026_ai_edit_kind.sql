-- Conversational edits to the reviewed model are a Gemini request kind of their own, so they are budgeted,
-- cached and logged like every other request. The constraint name is the one Postgres generated for the
-- inline check in 20261203000001_init.sql.
alter table public.ai_requests drop constraint if exists ai_requests_kind_check;
alter table public.ai_requests add constraint ai_requests_kind_check
  check (kind in ('analyze', 'resolve', 'refine', 'verify', 'edit'));
