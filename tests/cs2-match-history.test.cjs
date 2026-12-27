const test = require('node:test');
const assert = require('node:assert/strict');
const { isValveReplayUrl, summarizeValveMatchHistory } = require('../src/desktop/cs2-match-history.cjs');

const now = 1_798_500_000;
const replay = id => `https://replay${id}.valve.net/730/match-${id}.dem.bz2`;
const match = (id, secondsAgo, demo = replay(1)) => ({
  matchid: String(id), matchtime: now - secondsAgo,
  roundstatsall: demo ? [{ map: demo }] : [],
});

test('tries the newest downloadable match first', () => {
  const result = summarizeValveMatchHistory([match(3, 60), match(1, 180), match(2, 120)], [], now);
  assert.deepEqual(result.pending.map(item => item.matchId), ['3', '2', '1']);
  assert.equal(result.availableMatches, 3);
  assert.equal(result.recentMatches, 3);
  assert.equal(result.demoMatches, 3);
  assert.equal(result.diagnostic, null);
});

test('separates no history, old matches, missing demos and already synced matches', () => {
  assert.equal(summarizeValveMatchHistory([], [], now).diagnostic, 'no_history');
  assert.equal(summarizeValveMatchHistory([match(1, 15 * 86400)], [], now).diagnostic, 'no_recent_matches');
  assert.equal(summarizeValveMatchHistory([match(1, 60, null)], [], now).diagnostic, 'no_replays');
  const processed = summarizeValveMatchHistory([match(1, 60)], ['1'], now);
  assert.equal(processed.diagnostic, 'already_synced');
  assert.equal(processed.processedMatches, 1);
});

test('rejects replay addresses outside the Valve demo host and expected path', () => {
  assert.equal(isValveReplayUrl(replay(1)), true);
  assert.equal(isValveReplayUrl('http://replay193.valve.net/730/003859805942623240529_1206717076.dem.bz2'), true);
  for (const address of [
    'https://evil.example/730/match.dem.bz2',
    'https://replay1.valve.net:8443/730/match.dem.bz2',
    'https://replay1.valve.net/730/../other.dem.bz2',
    'https://replay1.valve.net/730/match.dem.bz2?download=1',
    'https://user@replay1.valve.net/730/match.dem.bz2',
    'file:///730/match.dem.bz2',
  ]) assert.equal(isValveReplayUrl(address), false, address);
});
