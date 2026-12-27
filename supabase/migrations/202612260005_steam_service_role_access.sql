-- The Steam auth Edge Function uses the service role for the one-time OpenID
-- state lifecycle and for updating the linked Steam profile after verification.
-- Client roles remain denied by the existing RLS rules and grants.
grant select, insert, update on table public.gamestats_steam_auth_states to service_role;
grant select, insert, update on table public.gamestats_steam_profiles to service_role;
