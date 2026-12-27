-- Paid, non-renewing monthly passes. Stripe session IDs make webhook retries safe.
create table if not exists public.gamestats_month_passes (
  stripe_session_id text primary key,
  user_id uuid not null references public.gamestats_accounts(user_id) on delete cascade,
  granted_until timestamptz not null,
  created_at timestamptz not null default now()
);
alter table public.gamestats_month_passes enable row level security;
revoke all on public.gamestats_month_passes from anon, authenticated;

create or replace function public.gamestats_grant_month_pass(p_user_id uuid, p_session_id text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  a public.gamestats_accounts%rowtype;
  until_at timestamptz;
begin
  if p_session_id is null or p_session_id !~ '^cs_[A-Za-z0-9_]+$' then
    raise exception 'invalid_session';
  end if;
  select * into a from public.gamestats_accounts where user_id = p_user_id for update;
  if not found then raise exception 'account_not_found'; end if;
  if exists (select 1 from public.gamestats_month_passes where stripe_session_id = p_session_id) then return; end if;
  -- Staff and lifetime accounts must never be downgraded by a delayed webhook.
  if a.role in ('admin','head_admin','owner') or a.premium_lifetime then return; end if;
  until_at := greatest(now(), coalesce(a.premium_expires_at, now())) + interval '1 month';
  insert into public.gamestats_month_passes(stripe_session_id,user_id,granted_until)
    values (p_session_id,p_user_id,until_at);
  update public.gamestats_accounts
    set role = 'premium', premium_expires_at = until_at, updated_at = now()
    where user_id = p_user_id;
end;
$$;
revoke all on function public.gamestats_grant_month_pass(uuid,text) from public, anon, authenticated;
grant execute on function public.gamestats_grant_month_pass(uuid,text) to service_role;
