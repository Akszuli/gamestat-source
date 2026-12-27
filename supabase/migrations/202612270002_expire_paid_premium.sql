-- Revoke expired paid access. Keep the subscription reference so a later
-- successful renewal can restore access through the Stripe webhook.
create extension if not exists pg_cron with schema pg_catalog;

create or replace function public.gamestats_expire_premium()
returns void
language sql security definer
set search_path = ''
as $$
  update public.gamestats_accounts
  set role = 'player'::public.gamestats_role, updated_at = now()
  where role = 'premium'::public.gamestats_role
    and not premium_lifetime
    and premium_expires_at is not null
    and premium_expires_at <= now();
$$;
revoke all on function public.gamestats_expire_premium() from public, anon, authenticated;
grant execute on function public.gamestats_expire_premium() to service_role;
create index if not exists gamestats_expiring_premium_idx on public.gamestats_accounts(premium_expires_at)
  where role = 'premium' and not premium_lifetime and premium_expires_at is not null;
select cron.schedule('gamestats-expire-premium', '*/5 * * * *', 'select public.gamestats_expire_premium()');
