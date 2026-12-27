import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSteamAssertion, verifySteamSignature } from '../supabase/functions/_shared/steam-openid.mjs';

const origins = new Set(['https://gamestat.eu']);
function fixture() {
  const state = '123e4567-e89b-42d3-a456-426614174000';
  const origin = 'https://gamestat.eu';
  const id = 'https://steamcommunity.com/openid/id/76561198000000000';
  const back = new URL('/steam/callback/', origin);
  back.searchParams.set('state', state);
  back.searchParams.set('origin', origin);
  const url = new URL('https://example.supabase.co/functions/v1/steam-auth/callback');
  for (const [k,v] of Object.entries({
    state, origin, 'openid.ns':'http://specs.openid.net/auth/2.0',
    'openid.mode':'id_res', 'openid.op_endpoint':'https://steamcommunity.com/openid/login',
    'openid.claimed_id':id, 'openid.identity':id, 'openid.return_to':back.href,
    'openid.response_nonce':'2026-12-27T12:00:00Zabc', 'openid.assoc_handle':'handle',
    'openid.signed':'op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle',
    'openid.sig':'signature',
  })) url.searchParams.set(k,v);
  return url;
}
test('accepts a structurally valid assertion', () => {
  assert.equal(validateSteamAssertion(fixture(), origins)?.steamId, '76561198000000000');
});
test('rejects unsigned identity, duplicates and mismatched state', () => {
  for (const change of [
    u => u.searchParams.set('openid.signed','op_endpoint,return_to,response_nonce,assoc_handle'),
    u => u.searchParams.append('openid.claimed_id','https://steamcommunity.com/openid/id/76561198000000001'),
    u => u.searchParams.set('state','123e4567-e89b-42d3-a456-426614174001'),
    u => u.searchParams.set('openid.op_endpoint','https://evil.example/openid/login'),
    u => u.searchParams.set('openid.return_to','https://evil.example/steam/callback/'),
  ]) {
    const url = fixture(); change(url);
    assert.equal(validateSteamAssertion(url, origins), null);
  }
});
test('requires a positive Steam verification response', async () => {
  let sent;
  assert.equal(await verifySteamSignature(fixture(), async (url, options) => {
    sent = options.body.get('openid.mode');
    assert.equal(url, 'https://steamcommunity.com/openid/login');
    return new Response('ns:http://specs.openid.net/auth/2.0\nis_valid:true\n');
  }), true);
  assert.equal(sent, 'check_authentication');
  assert.equal(await verifySteamSignature(fixture(), async () => new Response('is_valid:false\n')), false);
  assert.equal(await verifySteamSignature(fixture(), async () => new Response('is_valid:true\n', {status:500})), false);
});
