const test = require('node:test');
const assert = require('node:assert/strict');
const { parseSteamReturnLink } = require('../src/desktop/steam-return.cjs');

test('reads only recognized Steam return URLs and statuses', () => {
  assert.deepEqual(parseSteamReturnLink('gamestats://steam-connected?status=connected'), { status: 'connected' });
  assert.deepEqual(parseSteamReturnLink('gamestats://steam-connected?status=error&reason=profile_save'), { status: 'error', reason: 'profile_save' });
  assert.deepEqual(parseSteamReturnLink('gamestats://steam-connected?status=error&reason=not-safe'), { status: 'error', reason: 'server_error' });
  assert.deepEqual(parseSteamReturnLink('gamestats://steam-connected'), { status: 'focus' });
  assert.equal(parseSteamReturnLink('https://gamestat.eu/steam/complete/'), null);
  assert.equal(parseSteamReturnLink('gamestats://other?status=connected'), null);
});
