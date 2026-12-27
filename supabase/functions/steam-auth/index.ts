const allowedOrigins = new Set(['https://gamestat.eu', 'https://www.gamestat.eu', 'https://statistic-gg-pwa.onrender.com', 'http://localhost:3000']);
const steamOpenId = 'https://steamcommunity.com/openid/';

function json(origin: string, value: unknown, status = 200) {
  const headers = new Headers({ 'content-type': 'application/json', 'vary': 'Origin' });
  if (allowedOrigins.has(origin)) {
    headers.set('access-control-allow-origin', origin);
    headers.set('access-control-allow-headers', 'authorization, apikey, content-type, x-client-info');
    headers.set('access-control-allow-methods', 'POST, OPTIONS');
  }
  return new Response(JSON.stringify(value), { status, headers });
}

function env(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing server secret: ${name}`);
  return value;
}

function steamErrorRedirect(origin: string, reason: string) {
  const safeOrigin = allowedOrigins.has(origin) ? origin : 'https://gamestat.eu';
  const target = new URL(`${safeOrigin}/app/`);
  target.searchParams.set('steam', 'error');
  target.searchParams.set('steam_reason', reason);
  return Response.redirect(target.toString(), 303);
}

async function getUser(request: Request) {
  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) return null;
  const result = await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, {
    headers: { authorization, apikey: env('SUPABASE_ANON_KEY') },
  });
  return result.ok ? await result.json() as { id: string } : null;
}

async function adminFetch(path: string, init: RequestInit = {}) {
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  return await fetch(`${env('SUPABASE_URL')}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json', ...(init.headers ?? {}) },
  });
}

async function consumeQuota(userId: string, action: string, limit: number, windowSeconds: number) {
  const result = await adminFetch('rpc/gamestats_consume_rate_limit', {
    method: 'POST',
    body: JSON.stringify({ p_action: action, p_subject: userId, p_limit: limit, p_window_seconds: windowSeconds }),
  });
  if (!result.ok) throw new Error('Rate limit service unavailable');
  return await result.json() === true;
}

async function digest(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

async function start(userId: string, origin: string) {
  const nonce = crypto.randomUUID();
  const stored = await adminFetch('gamestats_steam_auth_states', {
    method: 'POST',
    headers: { prefer: 'return=minimal' },
    body: JSON.stringify({ state_hash: await digest(nonce), user_id: userId, expires_at: new Date(Date.now() + 10 * 60_000).toISOString() }),
  });
  if (!stored.ok) {
    console.error(`[steam-auth] state insert rejected (${stored.status}): ${(await stored.text()).slice(0, 500)}`);
    throw new Error(`Could not create a Steam sign-in state (HTTP ${stored.status})`);
  }
  const callback = 'https://gamestat.eu/steam/callback/';
  const returnOrigin = allowedOrigins.has(origin) ? origin : 'https://gamestat.eu';
  const returnUrl = new URL(callback);
  returnUrl.searchParams.set('state', nonce);
  returnUrl.searchParams.set('origin', returnOrigin);
  const params = new URLSearchParams({
    'openid.ns': 'http://specs.openid.net/auth/2.0',
    'openid.mode': 'checkid_setup',
    'openid.return_to': returnUrl.toString(),
    'openid.realm': 'https://gamestat.eu/',
    'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
    'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select',
  });
  return `${steamOpenId}login?${params}`;
}

async function verifyOpenId(requestUrl: URL) {
  const params = new URLSearchParams(requestUrl.search);
  const claimed = params.get('openid.claimed_id') ?? '';
  const identity = params.get('openid.identity') ?? '';
  const match = /^https?:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/.exec(claimed);
  if (!match || identity !== claimed || params.get('openid.mode') !== 'id_res') return { ok: false as const, reason: 'steam_response_invalid' };
  const nonce = requestUrl.searchParams.get('state') ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(nonce)) return { ok: false as const, reason: 'invalid_state' };
  const returnOrigin = requestUrl.searchParams.get('origin') ?? '';
  if (!allowedOrigins.has(returnOrigin)) return { ok: false as const, reason: 'invalid_return_origin' };
  let returnedUrl: URL;
  try { returnedUrl = new URL(params.get('openid.return_to') ?? ''); }
  catch { return { ok: false as const, reason: 'return_url_invalid' }; }
  const normalizedPath = returnedUrl.pathname.replace(/\/+$/, '') || '/';
  if (returnedUrl.origin !== 'https://gamestat.eu' || normalizedPath !== '/steam/callback') return { ok: false as const, reason: 'return_url_mismatch' };
  if (returnedUrl.searchParams.get('state') !== nonce || returnedUrl.searchParams.get('origin') !== returnOrigin) return { ok: false as const, reason: 'return_state_mismatch' };
  const check = new URLSearchParams();
  for (const [key, value] of params) if (key.startsWith('openid.')) check.append(key, value);
  check.set('openid.mode', 'check_authentication');
  const response = await fetch(`${steamOpenId}login`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: check });
  const verified = await response.text();
  if (!response.ok || !verified.includes('is_valid:true')) return { ok: false as const, reason: 'steam_signature_invalid' };
  return { ok: true as const, steamId: match[1], nonce };
}

async function steamProfile(steamId: string) {
  const key = Deno.env.get('STEAM_WEB_API_KEY');
  if (!key) return { personaName: `Steam ${steamId}`, avatar: null };
  const url = new URL('https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/');
  url.searchParams.set('key', key);
  url.searchParams.set('steamids', steamId);
  const response = await fetch(url);
  if (!response.ok) return { personaName: `Steam ${steamId}`, avatar: null };
  const json = await response.json() as { response?: { players?: Array<{ personaname?: string; avatarfull?: string }> } };
  const player = json.response?.players?.[0];
  return { personaName: player?.personaname || `Steam ${steamId}`, avatar: player?.avatarfull ?? null };
}

async function callback(request: Request) {
  const url = new URL(request.url);
  const state = url.searchParams.get('state') ?? '';
  const returnOrigin = url.searchParams.get('origin') ?? '';
  const nonce = state;
  if (!/^[0-9a-f-]{36}$/i.test(nonce) || !allowedOrigins.has(returnOrigin)) return steamErrorRedirect(returnOrigin, 'invalid_state');
  const result = await verifyOpenId(url);
  if (!result.ok) return steamErrorRedirect(returnOrigin, result.reason);
  if (result.nonce !== nonce) return steamErrorRedirect(returnOrigin, 'return_state_mismatch');
  const claimedState = await adminFetch(`gamestats_steam_auth_states?state_hash=eq.${await digest(nonce)}&used_at=is.null&expires_at=gt.${encodeURIComponent(new Date().toISOString())}`, {
    method: 'PATCH',
    headers: { prefer: 'return=representation' },
    body: JSON.stringify({ used_at: new Date().toISOString() }),
  });
  const states = await claimedState.json().catch(() => []);
  if (!claimedState.ok || !Array.isArray(states) || states.length !== 1) return steamErrorRedirect(returnOrigin, 'state_not_found');
  const userId = states[0].user_id as string;
  const profile = await steamProfile(result.steamId);
  const priorProfileResponse = await adminFetch(`gamestats_steam_profiles?user_id=eq.${encodeURIComponent(userId)}&select=connected_at&limit=1`);
  const priorProfiles = priorProfileResponse.ok ? await priorProfileResponse.json() as Array<{ connected_at?: string }> : [];
  const connectedAt = priorProfiles[0]?.connected_at ?? new Date().toISOString();
  const saved = await adminFetch('gamestats_steam_profiles?on_conflict=user_id', {
    method: 'POST',
    headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ user_id: userId, steamid64: result.steamId, persona_name: profile.personaName, avatar_url: profile.avatar, profile_url: `https://steamcommunity.com/profiles/${result.steamId}/`, connected_at: connectedAt, updated_at: new Date().toISOString() }),
  });
  if (!saved.ok) return steamErrorRedirect(returnOrigin, saved.status === 409 ? 'steam_already_linked' : 'profile_save');
  return Response.redirect(`${returnOrigin}/app/?steam=connected`, 303);
}

Deno.serve(async request => {
  const origin = request.headers.get('origin') ?? '';
  if (request.method === 'OPTIONS') return json(origin, {});
  const url = new URL(request.url);
  if (request.url.length > 8192) return json(origin, { error: 'Request URL is too long' }, 414);
  if (url.pathname.endsWith('/callback') && request.method === 'GET') {
    try { return await callback(request); } catch {
      const returnOrigin = url.searchParams.get('origin') ?? '';
      return steamErrorRedirect(returnOrigin, 'server_error');
    }
  }
  if (origin && !allowedOrigins.has(origin)) return json(origin, { error: 'Origin not allowed' }, 403);
  if (request.method !== 'POST') return json(origin, { error: 'Method not allowed' }, 405);
  const user = await getUser(request);
  if (!user) return json(origin, { error: 'Sign in to gamestat.eu before linking Steam.' }, 401);
  try {
    if (!await consumeQuota(user.id, 'steam-link', 8, 900)) {
      const limited = json(origin, { error: 'Too many Steam link attempts. Try again in 15 minutes.' }, 429);
      limited.headers.set('retry-after', '900');
      return limited;
    }
    return json(origin, { url: await start(user.id, origin) });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Steam sign-in could not start.';
    return json(origin, { error: message }, message === 'Rate limit service unavailable' ? 503 : 500);
  }
});
