alter table public.gamestats_cs2_rounds
  add column if not exists side text check (side in ('CT', 'T')),
  add column if not exists headshot_kills integer not null default 0 check (headshot_kills >= 0),
  add column if not exists assists integer not null default 0 check (assists >= 0),
  add column if not exists survived boolean,
  add column if not exists traded boolean,
  add column if not exists trade_kills integer not null default 0 check (trade_kills >= 0);
