alter table public.gamestats_steam_profiles
  add column if not exists connected_at timestamptz;

update public.gamestats_steam_profiles
set connected_at = coalesce(linked_at, updated_at, now())
where connected_at is null;

alter table public.gamestats_steam_profiles
  alter column connected_at set default now(),
  alter column connected_at set not null;

create index if not exists gamestats_cs2_matches_steam_time_idx
  on public.gamestats_cs2_matches(steamid64, ended_at desc);
