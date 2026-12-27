const allowedOrigins = new Set(['https://gamestat.eu', 'https://www.gamestat.eu', 'http://localhost:3000']);
const queues = new Set(['premier', 'competitive', 'wingman', 'unknown']);
const weaponNames = /^[a-z0-9_]{1,48}$/i;

function reply(origin: string, value: unknown, status = 200) {
  const headers = new Headers({ 'content-type': 'application/json', 'vary': 'Origin' });
  if (allowedOrigins.has(origin)) {
    headers.set('access-control-allow-origin', origin);
    headers.set('access-control-allow-headers', 'authorization, apikey, content-type');
    headers.set('access-control-allow-methods', 'POST, OPTIONS');
  }
  return new Response(JSON.stringify(value), { status, headers });
}
function env(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing server secret: ${name}`);
  return value;
}
async function userFrom(request: Request) {
  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) return null;
  const response = await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, { headers: { authorization, apikey: env('SUPABASE_ANON_KEY') } });
  return response.ok ? await response.json() as { id: string } : null;
}
async function db(path: string, init: RequestInit = {}) {
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  return await fetch(`${env('SUPABASE_URL')}/rest/v1/${path}`, { ...init, headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json', ...(init.headers ?? {}) } });
}
async function consumeQuota(userId: string) {
  const result = await db('rpc/gamestats_consume_rate_limit', {
    method: 'POST',
    body: JSON.stringify({ p_action: 'cs2-ingest', p_subject: userId, p_limit: 12, p_window_seconds: 600 }),
  });
  if (!result.ok) throw new Error('Rate limit service unavailable');
  return await result.json() === true;
}
async function readJsonLimited(request: Request, maximumBytes: number) {
  const length = Number(request.headers.get('content-length') ?? 0);
  if (length > maximumBytes) throw new Error('Payload is too large');
  if (!request.body) throw new Error('Missing request body');
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maximumBytes) {
      await reader.cancel();
      throw new Error('Payload is too large');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
}
function integer(value: unknown, min = 0, max = 100000) {
  return Number.isInteger(value) && Number(value) >= min && Number(value) <= max;
}
function safeWeaponStats(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const result: Record<string, { purchased: boolean; kills: number; damage: number }> = {};
  for (const [name, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!weaponNames.test(name) || !raw || typeof raw !== 'object') continue;
    const stat = raw as Record<string, unknown>;
    result[name] = { purchased: stat.purchased === true, kills: integer(stat.kills) ? Number(stat.kills) : 0, damage: integer(stat.damage) ? Number(stat.damage) : 0 };
  }
  return result;
}
Deno.serve(async request => {
  const origin = request.headers.get('origin') ?? '';
  if (request.method === 'OPTIONS') return reply(origin, {});
  if (request.method !== 'POST') return reply(origin, { error: 'Method not allowed' }, 405);
  if (origin && !allowedOrigins.has(origin)) return reply(origin, { error: 'Origin not allowed' }, 403);
  const user = await userFrom(request);
  if (!user) return reply(origin, { error: 'Sign in is required' }, 401);
  try {
    if (!request.headers.get('content-type')?.toLowerCase().includes('application/json')) return reply(origin, { error: 'Content-Type must be application/json' }, 415);
    if (!await consumeQuota(user.id)) {
      const limited = reply(origin, { error: 'Too many match uploads. Try again in 10 minutes.' }, 429);
      limited.headers.set('retry-after', '600');
      return limited;
    }
    const body = await readJsonLimited(request, 1_000_000);
    const match = body.match as Record<string, unknown> | undefined;
    const rounds = body.rounds;
    if (!match || !Array.isArray(rounds) || rounds.length < 1 || rounds.length > 100) return reply(origin, { error: 'Invalid match payload' }, 400);
    const id = typeof match.external_match_id === 'string' && match.external_match_id.length <= 160 ? match.external_match_id : '';
    const map = typeof match.map === 'string' ? match.map.trim().slice(0, 48) : '';
    const queue = typeof match.queue === 'string' ? match.queue : 'unknown';
    const source = match.source === 'demo' || match.source === 'gsi' ? match.source : '';
    const endedAt = typeof match.ended_at === 'string' ? new Date(match.ended_at) : new Date();
    const startedAt = typeof match.started_at === 'string' ? new Date(match.started_at) : null;
    if (!id || !map || !source || !queues.has(queue) || Number.isNaN(endedAt.getTime()) || endedAt.getTime() > Date.now() + 86_400_000 || (startedAt && (Number.isNaN(startedAt.getTime()) || startedAt > endedAt))) return reply(origin, { error: 'Invalid match metadata' }, 400);
    const linked = await db(`gamestats_steam_profiles?user_id=eq.${encodeURIComponent(user.id)}&select=steamid64&limit=1`);
    const profiles = await linked.json() as Array<{ steamid64: string }>;
    if (!linked.ok || !profiles[0]) return reply(origin, { error: 'Link Steam before sending match data' }, 409);
    if (typeof match.steamid64 !== 'string' || match.steamid64 !== profiles[0].steamid64) return reply(origin, { error: 'Demo SteamID does not match the linked Steam account' }, 403);
    const seenRounds = new Set<number>();
    const roundRows = (rounds as Array<Record<string, unknown>>).map((round, index) => {
      if (!integer(round.round_number, 1, 100) || seenRounds.has(Number(round.round_number)) || !integer(round.damage) || !integer(round.kills, 0, 100) || (!integer(round.purchase_spend, 0, 100000) && round.purchase_spend !== null) || typeof round.won !== 'boolean') throw new Error('Invalid round data');
      if ((round.side !== undefined && round.side !== null && round.side !== 'CT' && round.side !== 'T') ||
          (round.headshot_kills !== undefined && (!integer(round.headshot_kills, 0, 100) || Number(round.headshot_kills) > Number(round.kills))) ||
          (round.assists !== undefined && !integer(round.assists, 0, 100)) ||
          (round.trade_kills !== undefined && !integer(round.trade_kills, 0, 100)) ||
          (round.survived !== undefined && round.survived !== null && typeof round.survived !== 'boolean') ||
          (round.traded !== undefined && round.traded !== null && typeof round.traded !== 'boolean')) throw new Error('Invalid round metrics');
      seenRounds.add(Number(round.round_number));
      const weaponValues = Array.isArray(round.weapon_values)
        ? round.weapon_values.filter(value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 10000).slice(0, 64)
        : {};
      return {
        round_number: Number(round.round_number), won: round.won === true, damage: Number(round.damage), kills: Number(round.kills),
        first_kill: round.first_kill === true, first_death: round.first_death === true,
        side: round.side === 'CT' || round.side === 'T' ? round.side : null,
        headshot_kills: integer(round.headshot_kills, 0, 100) ? Number(round.headshot_kills) : 0,
        assists: integer(round.assists, 0, 100) ? Number(round.assists) : 0,
        survived: typeof round.survived === 'boolean' ? round.survived : null,
        traded: typeof round.traded === 'boolean' ? round.traded : null,
        trade_kills: integer(round.trade_kills, 0, 100) ? Number(round.trade_kills) : 0,
        purchase_spend: round.purchase_spend === null ? null : Number(round.purchase_spend),
        has_only_pistols: typeof round.has_only_pistols === 'boolean' ? round.has_only_pistols : null,
        weapon_values: weaponValues,
        equipment_bought: typeof round.equipment_bought === 'boolean' ? round.equipment_bought : null,
        grenade_count: integer(round.grenade_count, 0, 20) ? Number(round.grenade_count) : null,
        weapon_stats: safeWeaponStats(round.weapon_stats),
        teammate_steamids: Array.isArray(round.teammate_steamids) ? round.teammate_steamids.filter(item => typeof item === 'string' && /^\d{17}$/.test(item)).slice(0, 10) : [],
        _index: index,
      };
    });
    const matchInsert = await db('gamestats_cs2_matches?on_conflict=user_id,external_match_id', {
      method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify({ user_id: user.id, steamid64: profiles[0].steamid64, external_match_id: id, source, queue, map, started_at: startedAt?.toISOString() ?? null, ended_at: endedAt.toISOString(), rounds_played: roundRows.length, rounds_won: roundRows.filter(row => row.won).length, was_premade: typeof match.was_premade === 'boolean' ? match.was_premade : null }),
    });
    const matchRows = await matchInsert.json() as Array<{ id: string }>;
    if (!matchInsert.ok || !matchRows[0]) return reply(origin, { error: 'Could not save match' }, 500);
    const insertedRounds = await db('gamestats_cs2_rounds?on_conflict=match_id,round_number', {
      method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(roundRows.map(({ _index, ...round }) => ({ match_id: matchRows[0].id, ...round }))),
    });
    if (!insertedRounds.ok) return reply(origin, { error: 'Could not save match rounds' }, 500);
    return reply(origin, { ok: true, rounds: roundRows.length, source });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not process match data';
    const status = message === 'Payload is too large' ? 413 : message === 'Rate limit service unavailable' ? 503 : 400;
    return reply(origin, { error: message }, status);
  }
});
