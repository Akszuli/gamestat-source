-- Edge Functions use the service role to read and update billing fields.
-- RLS bypass does not grant SQL table privileges.
grant usage on schema public to service_role;
grant select (user_id, role, premium_lifetime, premium_expires_at, stripe_customer_id, stripe_subscription_id)
  on public.gamestats_accounts to service_role;
grant update (role, premium_lifetime, premium_expires_at, stripe_customer_id, stripe_subscription_id, updated_at)
  on public.gamestats_accounts to service_role;
