-- Durable, multi-instance-safe AI usage accounting with request-level uniqueness,
-- versioned pricing metadata, and strict owner-scoped RLS.

create table if not exists public.ai_usage_records (
  request_id text primary key check (char_length(request_id) between 1 and 128),
  user_id uuid not null references auth.users (id) on delete cascade,
  conversation_id text not null default '',
  model text not null check (char_length(model) between 1 and 160),
  provider text not null default 'openrouter' check (char_length(provider) between 1 and 64),
  status text not null check (status in ('pending', 'completed', 'failed', 'cancelled')),
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  real_cost_usd numeric(12,6),
  openrouter_fee_usd numeric(12,6),
  gst_usd numeric(12,6),
  total_user_cost_usd numeric(12,6),
  cost_status text not null check (cost_status in ('confirmed', 'estimated', 'unavailable')),
  pricing_version text not null default 'v1-2026-12',
  openrouter_fee_rate numeric(6,4) not null default 0.1600,
  gst_rate numeric(6,4) not null default 0.1800,
  actual_transaction_fee_usd numeric(12,6),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists ai_usage_records_user_created_idx
  on public.ai_usage_records (user_id, created_at desc);

create index if not exists ai_usage_records_conversation_idx
  on public.ai_usage_records (user_id, conversation_id, created_at desc);

alter table public.ai_usage_records enable row level security;

drop policy if exists ai_usage_records_select on public.ai_usage_records;
create policy ai_usage_records_select on public.ai_usage_records
  for select to authenticated
  using (user_id = (select auth.uid()));

revoke insert, update, delete, truncate on public.ai_usage_records from authenticated, anon;
grant select on public.ai_usage_records to authenticated;

create or replace function public.upsert_ai_usage_record(
  p_request_id text,
  p_user_id uuid,
  p_conversation_id text,
  p_model text,
  p_provider text,
  p_status text,
  p_input_tokens integer,
  p_output_tokens integer,
  p_real_cost_usd numeric,
  p_openrouter_fee_usd numeric,
  p_gst_usd numeric,
  p_total_user_cost_usd numeric,
  p_cost_status text,
  p_pricing_version text default 'v1-2026-12',
  p_openrouter_fee_rate numeric default 0.16,
  p_gst_rate numeric default 0.18,
  p_actual_transaction_fee_usd numeric default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_uid uuid := auth.uid();
  result_row public.ai_usage_records;
  existing_row public.ai_usage_records;
begin
  if caller_uid is not null and caller_uid <> p_user_id then
    raise exception 'forbidden: cannot write usage record for another user' using errcode = '42501';
  end if;

  select * into existing_row
  from public.ai_usage_records
  where request_id = p_request_id
  for update;

  if found then
    if existing_row.user_id <> p_user_id then
      raise exception 'forbidden: request_id belongs to another user' using errcode = '42501';
    end if;

    -- Already finalized with confirmed cost: idempotent return without double-charging.
    if existing_row.status = 'completed' and existing_row.cost_status = 'confirmed' then
      return to_jsonb(existing_row);
    end if;

    update public.ai_usage_records set
      status = p_status,
      input_tokens = greatest(existing_row.input_tokens, coalesce(p_input_tokens, 0)),
      output_tokens = greatest(existing_row.output_tokens, coalesce(p_output_tokens, 0)),
      real_cost_usd = coalesce(p_real_cost_usd, existing_row.real_cost_usd),
      openrouter_fee_usd = coalesce(p_openrouter_fee_usd, existing_row.openrouter_fee_usd),
      gst_usd = coalesce(p_gst_usd, existing_row.gst_usd),
      total_user_cost_usd = coalesce(p_total_user_cost_usd, existing_row.total_user_cost_usd),
      cost_status = case
        when p_cost_status = 'confirmed' then 'confirmed'
        when existing_row.cost_status = 'confirmed' then 'confirmed'
        else p_cost_status
      end,
      pricing_version = p_pricing_version,
      openrouter_fee_rate = p_openrouter_fee_rate,
      gst_rate = p_gst_rate,
      actual_transaction_fee_usd = coalesce(p_actual_transaction_fee_usd, existing_row.actual_transaction_fee_usd),
      completed_at = case
        when p_status in ('completed', 'failed', 'cancelled') then coalesce(existing_row.completed_at, now())
        else existing_row.completed_at
      end
    where request_id = p_request_id
    returning * into result_row;

    return to_jsonb(result_row);
  end if;

  insert into public.ai_usage_records (
    request_id, user_id, conversation_id, model, provider, status,
    input_tokens, output_tokens, real_cost_usd, openrouter_fee_usd,
    gst_usd, total_user_cost_usd, cost_status, pricing_version,
    openrouter_fee_rate, gst_rate, actual_transaction_fee_usd,
    created_at, completed_at
  ) values (
    p_request_id, p_user_id, coalesce(p_conversation_id, ''), p_model, coalesce(p_provider, 'openrouter'), p_status,
    greatest(0, coalesce(p_input_tokens, 0)), greatest(0, coalesce(p_output_tokens, 0)),
    p_real_cost_usd, p_openrouter_fee_usd, p_gst_usd, p_total_user_cost_usd,
    p_cost_status, coalesce(p_pricing_version, 'v1-2026-12'),
    coalesce(p_openrouter_fee_rate, 0.16), coalesce(p_gst_rate, 0.18),
    p_actual_transaction_fee_usd,
    now(),
    case when p_status in ('completed', 'failed', 'cancelled') then now() else null end
  )
  returning * into result_row;

  return to_jsonb(result_row);
end;
$$;

grant execute on function public.upsert_ai_usage_record(
  text, uuid, text, text, text, text, integer, integer,
  numeric, numeric, numeric, numeric, text, text, numeric, numeric, numeric
) to authenticated;
