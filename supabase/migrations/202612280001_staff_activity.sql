-- Download requests are counted when a signed-in user starts a download.
-- Public downloads cannot be attributed to an account.
create table if not exists public.gamestats_download_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  version text not null check (version ~ '^[0-9]+[.][0-9]+[.][0-9]+$'),
  created_at timestamptz not null default now()
);
create index if not exists gamestats_download_user_time_idx on public.gamestats_download_events(user_id, created_at desc);
create index if not exists gamestats_download_time_idx on public.gamestats_download_events(created_at desc, id desc);
alter table public.gamestats_download_events enable row level security;
revoke all on public.gamestats_download_events from anon, authenticated;

create or replace function public.gamestats_record_download(p_version text)
returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'not_authorized' using errcode = '42501'; end if;
  if p_version is null or p_version !~ '^[0-9]+[.][0-9]+[.][0-9]+$' or length(p_version)>24 then
    raise exception 'invalid_version' using errcode = '22023';
  end if;
  if not public.gamestats_consume_rate_limit('download-event',u,30,3600) then
    raise exception 'rate_limited' using errcode = '42900';
  end if;
  insert into public.gamestats_download_events(user_id,version) values(u,p_version);
end;
$$;
revoke all on function public.gamestats_record_download(text) from public, anon;
grant execute on function public.gamestats_record_download(text) to authenticated;

create table if not exists public.gamestats_payment_events (
  reference_id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  amount bigint not null check (amount >= 0),
  currency text not null check (currency ~ '^[a-z]{3}$'),
  plan text not null check (plan in ('monthly','month_pass','lifetime')),
  created_at timestamptz not null
);
create index if not exists gamestats_payment_time_idx on public.gamestats_payment_events(created_at desc, reference_id desc);
alter table public.gamestats_payment_events enable row level security;
revoke all on public.gamestats_payment_events from anon, authenticated;

create or replace function public.gamestats_record_payment(
  p_reference text, p_user uuid, p_amount bigint, p_currency text, p_plan text, p_created timestamptz
) returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.gamestats_payment_events(reference_id,user_id,amount,currency,plan,created_at)
  values(p_reference,p_user,p_amount,lower(p_currency),p_plan,p_created)
  on conflict (reference_id) do nothing;
end;
$$;
revoke all on function public.gamestats_record_payment(text,uuid,bigint,text,text,timestamptz) from public, anon, authenticated;
grant execute on function public.gamestats_record_payment(text,uuid,bigint,text,text,timestamptz) to service_role;

-- Keyset pagination stays bounded even with large download histories.
create or replace function public.gamestats_staff_activity(p_kind text, p_before timestamptz default null, p_cursor text default null, p_limit integer default 50)
returns table(event_id text, user_id uuid, email text, username text, detail text, amount bigint, currency text, happened_at timestamptz, account_downloads bigint)
language plpgsql stable security definer set search_path = '' as $$
declare r text := coalesce(public.gamestats_my_role()::text,'');
begin
  if p_limit is null or p_limit < 1 or p_limit > 100 then raise exception 'invalid_limit'; end if;
  if p_kind = 'downloads' and r in ('head_admin','owner') then
    return query select d.id::text,d.user_id,a.email,a.username,d.version,null::bigint,null::text,d.created_at,
      (select count(*) from public.gamestats_download_events x where x.user_id=d.user_id)
      from public.gamestats_download_events d join public.gamestats_accounts a on a.user_id=d.user_id
      where p_before is null or (d.created_at,d.id::text) < (p_before,coalesce(p_cursor,''))
      order by d.created_at desc,d.id::text desc limit p_limit;
  elsif p_kind = 'payments' and r = 'owner' then
    return query select p.reference_id,p.user_id,a.email,a.username,p.plan,p.amount,p.currency,p.created_at,null::bigint
      from public.gamestats_payment_events p join public.gamestats_accounts a on a.user_id=p.user_id
      where p_before is null or (p.created_at,p.reference_id) < (p_before,coalesce(p_cursor,''))
      order by p.created_at desc,p.reference_id desc limit p_limit;
  else raise exception 'not_authorized' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.gamestats_staff_activity(text,timestamptz,text,integer) from public, anon;
grant execute on function public.gamestats_staff_activity(text,timestamptz,text,integer) to authenticated;

create or replace function public.gamestats_staff_activity_count(p_kind text)
returns bigint language plpgsql stable security definer set search_path = '' as $$
declare r text := coalesce(public.gamestats_my_role()::text,'');
begin
  if p_kind='downloads' and r in ('head_admin','owner') then
    return (select count(*) from public.gamestats_download_events);
  elsif p_kind='payments' and r='owner' then
    return (select count(*) from public.gamestats_payment_events);
  end if;
  raise exception 'not_authorized' using errcode='42501';
end;
$$;
revoke all on function public.gamestats_staff_activity_count(text) from public, anon;
grant execute on function public.gamestats_staff_activity_count(text) to authenticated;

-- Premium access is granted by verified payments. Staff roles are owner-managed.
create or replace function public.gamestats_set_role(target_user_id uuid, next_role public.gamestats_role)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(public.gamestats_my_role()::text,'') <> 'owner' then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  if next_role not in ('player','admin','head_admin') then
    raise exception 'invalid_role' using errcode = '22023';
  end if;
  update public.gamestats_accounts set role=case
      when next_role='player' and (premium_lifetime or premium_expires_at>now()) then 'premium'::public.gamestats_role
      else next_role end, updated_at=now()
    where user_id=target_user_id and role <> 'owner';
  if not found then raise exception 'account_not_found_or_protected'; end if;
end;
$$;
revoke all on function public.gamestats_set_role(uuid,public.gamestats_role) from public, anon;
grant execute on function public.gamestats_set_role(uuid,public.gamestats_role) to authenticated;
