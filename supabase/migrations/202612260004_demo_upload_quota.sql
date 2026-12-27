-- Allow a signed-in account to consume only its own demo-upload quota.
-- The limit values are enforced by the Render parser API; this function never
-- accepts a target user id, so a client cannot spend another account's quota.
create or replace function public.gamestats_consume_own_rate_limit(
  p_action text,
  p_limit integer,
  p_window_seconds integer
)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null or p_action <> 'demo-upload' then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  return public.gamestats_consume_rate_limit(p_action, current_user_id, p_limit, p_window_seconds);
end;
$$;
revoke all on function public.gamestats_consume_own_rate_limit(text, integer, integer) from public, anon;
grant execute on function public.gamestats_consume_own_rate_limit(text, integer, integer) to authenticated;
