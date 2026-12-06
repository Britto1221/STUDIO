-- Commit the assistant card, artifact and current-model pointer together.
create function public.save_chat_artifact_reply(
  p_conversation_id uuid,
  p_reply jsonb,
  p_artifact jsonb
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  conversation public.conversations%rowtype;
  reply public.chat_messages%rowtype;
  artifact_id uuid := (p_artifact ->> 'id')::uuid;
  artifact_kind text := p_artifact ->> 'kind';
  parent_artifact_id uuid := (p_artifact ->> 'parent_id')::uuid;
  artifact_version integer := 1;
begin
  select * into conversation from public.conversations
    where id = p_conversation_id and user_id = (select auth.uid())
    for update;
  if not found then return null; end if;

  if parent_artifact_id is not null then
    select a.version + 1 into artifact_version from public.artifacts a
      where a.id = parent_artifact_id and a.conversation_id = conversation.id
        and a.kind = '3d_model' and artifact_kind = '3d_model';
    if not found then return null; end if;
  end if;

  insert into public.chat_messages (conversation_id, role, content, blocks, tool_calls, error_code)
    values (conversation.id, 'assistant', p_reply ->> 'content',
      p_reply -> 'blocks', p_reply -> 'tool_calls', p_reply ->> 'error_code')
    returning * into reply;

  insert into public.artifacts (id, conversation_id, message_id, project_id, kind, title,
    summary, version, parent_id, payload, thumbnail_url)
    values (artifact_id, conversation.id, reply.id, conversation.project_id, artifact_kind,
      p_artifact ->> 'title', p_artifact ->> 'summary', artifact_version, parent_artifact_id,
      p_artifact -> 'payload', p_artifact ->> 'thumbnail_url');

  if artifact_kind = '3d_model' then
    update public.conversations set model_id = artifact_id where id = conversation.id;
  end if;
  return to_jsonb(reply);
end;
$$;

revoke execute on function public.save_chat_artifact_reply(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_chat_artifact_reply(uuid, jsonb, jsonb) to authenticated;
