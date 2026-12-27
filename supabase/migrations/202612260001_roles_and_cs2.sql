-- Account roles and private admin directory for gamestats.eu.
-- Apply with Supabase SQL Editor or `supabase db push` after linking the project.

do $$ begin
  create type public.gamestats_role as enum ('player', 'premium', 'admin', 'head_admin', 'owner');
exception when duplicate_object then null;
end $$;

create table if not exists public.gamestats_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  username text not null default '',
  role public.gamestats_role not null default 'player',
  premium_lifetime boolean not null default false,
  premium_expires_at timestamptz,
  stripe_customer_id text,
  stripe_subscription_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.gamestats_accounts add column if not exists premium_lifetime boolean not null default false;
alter table public.gamestats_accounts add column if not exists premium_expires_at timestamptz;
alter table public.gamestats_accounts add column if not exists stripe_customer_id text;
alter table public.gamestats_accounts add column if not exists stripe_subscription_id text;

alter table public.gamestats_accounts enable row level security;
revoke all on table public.gamestats_accounts from anon, authenticated;
grant select on table public.gamestats_accounts to authenticated;
drop policy if exists "Users can read only their own gamestats account" on public.gamestats_accounts;
create policy "Users can read only their own gamestats account"
  on public.gamestats_accounts for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.gamestats_sync_auth_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.gamestats_accounts(user_id, email, username, role)
  values (
    new.id,
    lower(coalesce(new.email, '')),
    coalesce(new.raw_user_meta_data ->> 'username', ''),
    'player'::public.gamestats_role
  )
  on conflict (user_id) do update set
    email = excluded.email,
    username = case when excluded.username <> '' then excluded.username else public.gamestats_accounts.username end,
    updated_at = now();
  return new;
end;
$$;
revoke all on function public.gamestats_sync_auth_account() from public, anon, authenticated;
drop trigger if exists gamestats_sync_auth_account on auth.users;
create trigger gamestats_sync_auth_account
  after insert or update of email, raw_user_meta_data on auth.users
  for each row execute function public.gamestats_sync_auth_account();

-- Seed accounts that were created before this migration as regular players.
insert into public.gamestats_accounts(user_id, email, username, role)
select u.id, lower(u.email), coalesce(u.raw_user_meta_data ->> 'username', ''), 'player'::public.gamestats_role
from auth.users u
where u.email is not null
on conflict (user_id) do update set
  email = excluded.email,
  updated_at = now();

-- Bootstrap one initial owner privately from the Supabase SQL Editor. The
-- address is intentionally not stored in the repository or client bundle.
create or replace function public.gamestats_bootstrap_owner(owner_email text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if nullif(lower(trim(owner_email)), '') is null then
    raise exception 'owner_email_required' using errcode = '22023';
  end if;
  if exists (select 1 from public.gamestats_accounts a where a.role = 'owner') then
    raise exception 'owner_already_configured' using errcode = '23505';
  end if;
  update public.gamestats_accounts set role = 'owner', updated_at = now()
    where email = lower(trim(owner_email));
  if not found then
    raise exception 'owner_account_not_found' using errcode = 'P0002';
  end if;
end;
$$;
revoke all on function public.gamestats_bootstrap_owner(text) from public, anon, authenticated;
grant execute on function public.gamestats_bootstrap_owner(text) to service_role;

create or replace function public.gamestats_my_role()
returns public.gamestats_role
language sql stable security definer
set search_path = ''
as $$
  select case
    when a.role = 'premium' and not a.premium_lifetime and a.premium_expires_at is not null and a.premium_expires_at <= now()
      then 'player'::public.gamestats_role
    else a.role
  end
  from public.gamestats_accounts a where a.user_id = (select auth.uid())
$$;
revoke all on function public.gamestats_my_role() from public, anon;
grant execute on function public.gamestats_my_role() to authenticated;

create or replace function public.gamestats_admin_directory()
returns table(user_id uuid, email text, username text, role public.gamestats_role, created_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if public.gamestats_my_role() is null or public.gamestats_my_role() not in ('admin', 'head_admin', 'owner') then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  return query
    select a.user_id, a.email, a.username, a.role, a.created_at
    from public.gamestats_accounts a
    order by case a.role
      when 'owner' then 1 when 'head_admin' then 2 when 'admin' then 3
      when 'premium' then 4 else 5 end, lower(a.email);
end;
$$;
revoke all on function public.gamestats_admin_directory() from public, anon;
grant execute on function public.gamestats_admin_directory() to authenticated;

create or replace function public.gamestats_set_role(target_user_id uuid, next_role public.gamestats_role)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if coalesce(public.gamestats_my_role()::text, '') <> 'owner' then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  if next_role = 'owner' then
    raise exception 'owner_role_cannot_be_granted' using errcode = '22023';
  end if;
  if not exists (select 1 from public.gamestats_accounts a where a.user_id = target_user_id) then
    raise exception 'account_not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.gamestats_accounts a where a.user_id = target_user_id and a.role = 'owner') then
    raise exception 'owner_role_cannot_be_changed' using errcode = '22023';
  end if;
  update public.gamestats_accounts set role = next_role, updated_at = now()
    where user_id = target_user_id;
end;
$$;
revoke all on function public.gamestats_set_role(uuid, public.gamestats_role) from public, anon;
grant execute on function public.gamestats_set_role(uuid, public.gamestats_role) to authenticated;

