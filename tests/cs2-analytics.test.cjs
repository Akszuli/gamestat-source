const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname, '../src/lib/cs2-analytics.ts'), 'utf8');
const javascript = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
const analytics = import(`data:text/javascript;base64,${Buffer.from(javascript).toString('base64')}`);

test('computes KAST, headshot rate, trades and CT/T results from parsed rounds', async () => {
  const { calculateCs2Stats } = await analytics;
  const rounds = [
    { number: 1, players: [{ steamId: '76561198000000001', teamId: '', side: 'CT', wonRound: true, damage: 90, kills: 1, headshotKills: 1, assists: 0, survived: true, traded: false, tradeKills: 0, firstKill: false, firstDeath: false, purchaseSpend: 500, weaponValues: [], hasOnlyPistols: true, boughtEquipment: false, grenadeCount: 0, weaponDamage: {}, weaponKills: {}, weaponPurchased: {}, teammates: [] }] },
    { number: 2, players: [{ steamId: '76561198000000001', teamId: '', side: 'T', wonRound: false, damage: 40, kills: 0, headshotKills: 0, assists: 0, survived: false, traded: true, tradeKills: 1, firstKill: false, firstDeath: true, purchaseSpend: 2000, weaponValues: [], hasOnlyPistols: false, boughtEquipment: true, grenadeCount: 2, weaponDamage: {}, weaponKills: {}, weaponPurchased: {}, teammates: [] }] },
    { number: 3, players: [{ steamId: '76561198000000001', teamId: '', side: 'T', wonRound: true, damage: 0, kills: 0, headshotKills: 0, assists: 0, survived: false, traded: false, tradeKills: 0, firstKill: false, firstDeath: false, purchaseSpend: 4500, weaponValues: [], hasOnlyPistols: false, boughtEquipment: true, grenadeCount: 4, weaponDamage: {}, weaponKills: {}, weaponPurchased: {}, teammates: [] }] },
  ];
  const stats = calculateCs2Stats([{ id: 'm1', playedAt: '2026-12-27T12:00:00Z', queue: 'unknown', map: 'Mirage', rounds }], '76561198000000001');
  assert.equal(stats.kastRate, 2 / 3);
  assert.equal(stats.headshotRate, 1);
  assert.equal(stats.tradeKills, 1);
  assert.deepEqual(stats.sides.ct, { played: 1, wins: 1, winRate: 1 });
  assert.deepEqual(stats.sides.t, { played: 2, wins: 1, winRate: 0.5 });
  assert.deepEqual(stats.eco, { played: 1, wins: 1, winRate: 1 });
  assert.deepEqual(stats.forceBuy, { played: 1, wins: 0, winRate: 0 });
  assert.deepEqual(stats.fullBuy, { played: 1, wins: 1, winRate: 1 });
});
