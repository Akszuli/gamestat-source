# Security policy

## Reporting a vulnerability

Use the repository's **Security → Report a vulnerability** option when private vulnerability reporting is enabled. Include the affected version, impact and steps to reproduce. Avoid posting credentials, user data or exploit details in public issues. If private reporting is unavailable, contact the project maintainer through a private channel first.

## Security operations

## What this implementation protects

- Account, Steam, match, and round records have row-level security. Match writes require a valid GameStats session and the SteamID linked to that same account.
- Stripe and Steam provider secrets are used only by Supabase Edge Functions. Never place service-role, Stripe, Resend, Steam Web API, or signing secrets in a `NEXT_PUBLIC_*` variable or in Git.
- The new migration limits account reads to display and Premium status fields, records role changes in a private audit table, and adds atomic per-account quotas to match ingest, Steam linking, and Premium actions.
- Match ingest rejects oversized payloads, duplicate round numbers, invalid metadata, and mismatched Steam accounts.
- Render sends baseline browser security headers. This does not replace an upstream WAF.

## DDoS and abuse protection

A check performed by JavaScript in a visitor's browser cannot stop a DDoS: an attacker can skip the page and call the service directly. Do not add a fake “network security check” or a client-side IP block.

Use layered protection:

1. Keep the public site behind Render's edge. If adding Cloudflare, proxy only the website hostname after confirming Render's custom-domain TLS works. Keep email, Resend, Supabase verification, and other service DNS records in the DNS mode their providers require.
2. In Cloudflare, enable the managed WAF rules and DDoS protection. Add a conservative rate-limit rule for repeated requests to the website and login pages; begin in log/challenge mode and watch false positives before blocking.
3. In Supabase **Authentication → Rate Limits**, keep provider defaults enabled and set CAPTCHA protection for sign-up, password recovery, and other public auth flows. Configure Turnstile/hCaptcha there; do not make CAPTCHA keys public beyond the provider's intended site key.
4. Keep Supabase project spend/usage alerts enabled. The SQL quotas in this repository cap authenticated expensive actions; they cannot prevent traffic from reaching the provider edge, so provider-side controls remain required.
5. Review Supabase Auth, Edge Function, and database logs after a deploy. Alert on repeated 401/403/429 responses, unusual ingest volume, and failed database calls.

## Before production launch

- Apply all migrations in order, then deploy all Edge Functions. Confirm each function is using JWT verification as intended; these three functions validate the Supabase session themselves because the Steam callback and Stripe webhook have provider-specific public entry points.
- Configure production OAuth redirect URLs and the exact site origin in Supabase Auth. Remove local development origins after local development is no longer needed.
- Use separate test and live Stripe keys/webhooks. Verify signed webhooks in Stripe before enabling live checkout.
- Test with a real finished demo and compare parsed rounds against the in-game/demo data. A local parser's result is user-supplied and can be altered by a modified client; do not use these records for public rankings, prizes, or enforcement.
- Establish a tested backup/restore routine and a support process for account deletion and privacy requests.


### Sync admission limits

The Render sync API now bounds concurrent requests and uses per-process
token buckets for total traffic and the ASGI peer address. Defaults are
16 concurrent requests, 180 requests per minute per peer and 1,200 total
per minute. Set `SYNC_MAX_ACTIVE`, `SYNC_REQUESTS_PER_MINUTE` and
`SYNC_TOTAL_REQUESTS_PER_MINUTE` to tune these limits. A 429 response
includes Retry-After. If the hosting proxy shares a peer address across
users, tune the peer limit or configure Uvicorn trusted proxy addresses
for the actual hosting network. Do not trust arbitrary forwarded headers.
These controls protect expensive application work and reset on restart.
They do not replace distributed, provider-side DDoS mitigation.
