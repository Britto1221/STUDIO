-- Self-service data deletion. ai_requests has no delete policy by design (users cannot rewrite
-- the usage ledger), so the one sanctioned way to erase everything is this function. It only ever
-- touches rows owned by the caller. Storage objects are removed by the server action through the
-- Storage API (deleting storage.objects rows in SQL would orphan the files).
-- The auth user itself is not deleted: the owner removes the login in the Supabase dashboard.

create or replace function public.delete_my_data() returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  delete from public.ai_requests where user_id = uid;
  delete from public.calculator_entries where user_id = uid;
  delete from public.calculator_favourites where user_id = uid;
  -- cascades to vision_assets, vision_prompt_versions, vision_verifications
  delete from public.vision_sessions where user_id = uid;
  -- cascades to tasks, milestones, files, notes, feedback, specs
  delete from public.projects where user_id = uid;

  -- Keep the profile row (the login still exists) but reset everything stored about the person's use.
  update public.profiles
     set ai_enabled = false, ai_consent_at = null, dashboard = '{}'::jsonb, storage_bytes = 0
   where id = uid;
end $$;

revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;
