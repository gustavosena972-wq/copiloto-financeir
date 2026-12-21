-- Exported from production supabase_migrations (version 20261102213828). Do not edit by hand.

create table if not exists app_private.auth_rate_limits (
  bucket_key text primary key,
  window_started_at timestamptz not null default now(),
  attempts integer not null default 0,
  updated_at timestamptz not null default now()
);
revoke all on app_private.auth_rate_limits from public, anon, authenticated;
grant all on app_private.auth_rate_limits to service_role;

create or replace function public.consume_auth_rate_limit(
  p_bucket_key text,
  p_max_attempts integer,
  p_window_seconds integer
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_allowed boolean;
begin
  if p_bucket_key is null or length(p_bucket_key) < 32
     or p_max_attempts < 1 or p_window_seconds < 1 then
    return false;
  end if;

  insert into app_private.auth_rate_limits(bucket_key, window_started_at, attempts, updated_at)
  values (p_bucket_key, now(), 1, now())
  on conflict (bucket_key) do update
    set attempts = case
          when app_private.auth_rate_limits.window_started_at
               <= now() - make_interval(secs => p_window_seconds) then 1
          else app_private.auth_rate_limits.attempts + 1
        end,
        window_started_at = case
          when app_private.auth_rate_limits.window_started_at
               <= now() - make_interval(secs => p_window_seconds) then now()
          else app_private.auth_rate_limits.window_started_at
        end,
        updated_at = now()
  returning attempts <= p_max_attempts into v_allowed;

  return v_allowed;
end;
$$;

revoke all on function public.consume_auth_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_auth_rate_limit(text, integer, integer) to service_role;
