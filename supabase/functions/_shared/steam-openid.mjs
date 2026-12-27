const endpoint = 'https://steamcommunity.com/openid/login';
const requiredSigned = ['op_endpoint', 'claimed_id', 'identity', 'return_to', 'response_nonce', 'assoc_handle'];

// Validate the assertion shape before asking Steam to verify its signature.
export function validateSteamAssertion(url, allowedOrigins) {
  const p = url.searchParams;
  for (const key of ['state', 'origin', 'openid.ns', 'openid.mode', 'openid.signed',
    'openid.sig', ...requiredSigned.map(name => 'openid.' + name)]) {
    if (p.getAll(key).length !== 1 || !p.get(key)) return null;
  }
  if (p.get('openid.ns') !== 'http://specs.openid.net/auth/2.0' ||
      p.get('openid.mode') !== 'id_res' || p.get('openid.op_endpoint') !== endpoint) return null;
  const signed = new Set(p.get('openid.signed').split(','));
  if (!requiredSigned.every(name => signed.has(name))) return null;
  const claimed = p.get('openid.claimed_id');
  const match = /^https?:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/.exec(claimed);
  if (!match || p.get('openid.identity') !== claimed) return null;
  const id = BigInt(match[1]);
  if (id < 76561197960265728n || id > 76561202255233023n) return null;
  const nonce = p.get('state');
  const origin = p.get('origin');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(nonce) ||
      !allowedOrigins.has(origin)) return null;
  let back;
  try { back = new URL(p.get('openid.return_to')); } catch { return null; }
  if (back.origin !== 'https://gamestat.eu' || back.pathname.replace(/\/$/, '') !== '/steam/callback' ||
      back.username || back.password || back.hash || [...back.searchParams].length !== 2 ||
      back.searchParams.get('state') !== nonce || back.searchParams.get('origin') !== origin) return null;
  return { steamId: match[1], nonce };
}

export async function verifySteamSignature(url, fetcher = fetch) {
  const body = new URLSearchParams();
  for (const [key, value] of url.searchParams) if (key.startsWith('openid.')) body.append(key, value);
  body.set('openid.mode', 'check_authentication');
  const response = await fetcher(endpoint, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body, signal: AbortSignal.timeout(10000), redirect: 'error',
  });
  return response.ok && /^is_valid:true\s*$/m.test(await response.text());
}
