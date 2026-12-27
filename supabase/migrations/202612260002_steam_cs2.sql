-- Steam account links and private CS2 match data.
create table if not exists public.gamestats_steam_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  steamid64 text not null unique check (steamid64 ~ '^[0-9]{17}$'),
  persona_name text not null,
  avatar_url text,
  profile_url text not null,
  linked_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.gamestats_steam_profiles enable row level security;
revoke all on public.gamestats_steam_profiles from anon, authenticated;
grant select on public.gamestats_steam_profiles to authenticated;
drop policy if exists "Users can read their own Steam profile" on public.gamestats_steam_profiles;
create policy "Users can read their own Steam profile"
  on public.gamestats_steam_profiles for select to authenticated
  using (user_id = (select auth.uid()));

create table if not exists public.gamestats_steam_auth_states (
  state_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz
);
alter table public.gamestats_steam_auth_states enable row level security;
revoke all on public.gamestats_steam_auth_states from anon, authenticated;

create table if not exists public.gamestats_cs2_matches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  steamid64 text not null,
  external_match_id text not null,
  source text not null check (source in ('gsi', 'demo')),
  was_premade boolean,
  queue text not null check (queue in ('premier', 'competitive', 'wingman', 'unknown')),
  map text not null,
  started_at timestamptz,
  ended_at timestamptz not null,
  rounds_played integer not null check (rounds_played >= 0),
  rounds_won integer not null check (rounds_won >= 0 and rounds_won <= rounds_played),
  inserted_at timestamptz not null default now(),
  unique (user_id, external_match_id)
);
alter table public.gamestats_cs2_matches enable row level security;
revoke all on public.gamestats_cs2_matches from anon, authenticated;
grant select on public.gamestats_cs2_matches to authenticated;
drop policy if exists "Users can read their own CS2 matches" on public.gamestats_cs2_matches;
create policy "Users can read their own CS2 matches"
  on public.gamestats_cs2_matches for select to authenticated
  using (user_id = (select auth.uid()));

create table if not exists public.gamestats_cs2_rounds (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.gamestats_cs2_matches(id) on delete cascade,
  round_number integer not null check (round_number > 0),
  won boolean not null,
  damage integer not null default 0 check (damage >= 0),
  kills integer not null default 0 check (kills >= 0),
  first_kill boolean not null default false,
  first_death boolean not null default false,
  purchase_spend integer check (purchase_spend >= 0),
  has_only_pistols boolean,
  weapon_values jsonb not null default '{}'::jsonb,
  equipment_bought boolean,
  grenade_count integer,
  weapon_stats jsonb not null default '{}'::jsonb,
  teammate_steamids text[] not null default '{}',
  unique (match_id, round_number)
);
alter table public.gamestats_cs2_rounds enable row level security;
revoke all on public.gamestats_cs2_rounds from anon, authenticated;
grant select on public.gamestats_cs2_rounds to authenticated;
drop policy if exists "Users can read their own CS2 rounds" on public.gamestats_cs2_rounds;
create policy "Users can read their own CS2 rounds"
  on public.gamestats_cs2_rounds for select to authenticated
  using (exists (
    select 1 from public.gamestats_cs2_matches m
    where m.id = match_id and m.user_id = (select auth.uid())
  ));

create index if not exists gamestats_cs2_matches_user_time_idx
  on public.gamestats_cs2_matches(user_id, ended_at desc);
create index if not exists gamestats_cs2_rounds_match_round_idx
  on public.gamestats_cs2_rounds(match_id, round_number);

