-- Security hardening for account data, role auditability, and authenticated API quotas.

-- Client sessions can read safe account fields for their own account only.
-- Payment identifiers remain available to service-role Edge Functions only.
revoke all on table public.gamestats_accounts from anon, authenticated;
grant select (user_id, email, username, role, premium_lifetime, premium_expires_at, created_at, updated_at)
  on table public.gamestats_accounts to authenticated;

create table if not exists public.gamestats_account_role_audit (
  id bigint generated always as identity primary key,
  account_user_id uuid not null references auth.users(id) on delete cascade,
  old_role public.gamestats_role not null,
  new_role public.gamestats_role not null,
  changed_by uuid references auth.users(id) on delete set null,
  changed_at timestamptz not null default now()
);
alter table public.gamestats_account_role_audit enable row level security;
revoke all on table public.gamestats_account_role_audit from anon, authenticated;
create index if not exists gamestats_role_audit_account_time_idx
  on public.gamestats_account_role_audit(account_user_id, changed_at desc);

create or replace function public.gamestats_audit_role_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.role is distinct from old.role then
    insert into public.gamestats_account_role_audit(account_user_id, old_role, new_role, changed_by)
    values (new.user_id, old.role, new.role, auth.uid());
  end if;
  return new;
end;
$$;
revoke all on function public.gamestats_audit_role_change() from public, anon, authenticated;
drop trigger if exists gamestats_audit_role_change on public.gamestats_accounts;
create trigger gamestats_audit_role_change
  after update of role on public.gamestats_accounts
  for each row execute function public.gamestats_audit_role_change();

-- A small atomic fixed-window quota for authenticated, expensive operations.
-- This complements, but does not replace, provider-side WAF/DDoS controls.
create table if not exists public.gamestats_rate_limits (
  action text not null check (action ~ '^[a-z0-9_-]{1,48}$'),
  subject uuid not null references auth.users(id) on delete cascade,
  window_started_at timestamptz not null,
  hits integer not null check (hits > 0),
  primary key (action, subject)
);
alter table public.gamestats_rate_limits enable row level security;
revoke all on table public.gamestats_rate_limits from anon, authenticated;

create or replace function public.gamestats_consume_rate_limit(
  p_action text,
  p_subject uuid,
  p_limit integer,
  p_window_seconds integer
)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  current_hits integer;
begin
  if p_action is null or p_action !~ '^[a-z0-9_-]{1,48}$'
    or p_subject is null
    or p_limit < 1 or p_limit > 100
    or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'invalid_rate_limit_arguments' using errcode = '22023';
  end if;

  insert into public.gamestats_rate_limits as current_limit(action, subject, window_started_at, hits)
  values (p_action, p_subject, now(), 1)
  on conflict (action, subject) do update set
    window_started_at = case
      when current_limit.window_started_at <= now() - make_interval(secs => p_window_seconds) then now()
      else current_limit.window_started_at
    end,
    hits = case
      when current_limit.window_started_at <= now() - make_interval(secs => p_window_seconds) then 1
      else current_limit.hits + 1
    end
  returning hits into current_hits;

  return current_hits <= p_limit;
end;
$$;
revoke all on function public.gamestats_consume_rate_limit(text, uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.gamestats_consume_rate_limit(text, uuid, integer, integer) to service_role;

-- Keep staff account browsing bounded for large account populations.
create index if not exists gamestats_accounts_directory_order_idx
  on public.gamestats_accounts (
    (case role when 'owner' then 1 when 'head_admin' then 2 when 'admin' then 3 when 'premium' then 4 else 5 end),
    lower(email), user_id
  );

create or replace function public.gamestats_admin_directory_page(p_limit integer default 50, p_offset integer default 0)
returns table(user_id uuid, email text, username text, role public.gamestats_role, created_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if coalesce(public.gamestats_my_role()::text, '') not in ('admin', 'head_admin', 'owner') then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  if p_limit < 1 or p_limit > 100 or p_offset < 0 or p_offset > 10000000 then
    raise exception 'invalid_pagination' using errcode = '22023';
  end if;
  return query
    select a.user_id, a.email, a.username, a.role, a.created_at
    from public.gamestats_accounts a
    order by case a.role
      when 'owner' then 1 when 'head_admin' then 2 when 'admin' then 3
      when 'premium' then 4 else 5 end, lower(a.email), a.user_id
    limit p_limit offset p_offset;
end;
$$;
revoke all on function public.gamestats_admin_directory_page(integer, integer) from public, anon;
grant execute on function public.gamestats_admin_directory_page(integer, integer) to authenticated;
revoke all on function public.gamestats_admin_directory() from public, anon, authenticated;

