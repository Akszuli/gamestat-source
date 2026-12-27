export type Cs2Queue = 'premier' | 'competitive' | 'wingman' | 'unknown';
export type Cs2PlayerRound = {
  steamId: string;
  teamId: string;
  wonRound: boolean;
  damage: number;
  kills: number;
  firstKill: boolean;
  firstDeath: boolean;
  side?: 'CT' | 'T' | null;
  headshotKills?: number;
  assists?: number;
  survived?: boolean | null;
  traded?: boolean | null;
  tradeKills?: number;
  purchaseSpend: number | null;
  weaponValues: number[];
  hasOnlyPistols: boolean | null;
  boughtEquipment: boolean | null;
  grenadeCount: number | null;
  weaponDamage: Record<string, number>;
  weaponKills: Record<string, number>;
  weaponPurchased: Record<string, boolean>;
  teammates: string[];
};
export type Cs2Round = { number: number; players: Cs2PlayerRound[] };
export type Cs2Match = { id: string; playedAt: string; queue: Cs2Queue; map: string; wasPremade?: boolean; rounds: Cs2Round[] };
export type Cs2Filters = { since?: number; queue?: Cs2Queue; map?: string };

const isFullBuy = (round: Cs2PlayerRound): boolean | null => {
  if (round.purchaseSpend !== null) return round.purchaseSpend > 4000;
  if (round.weaponValues.some(value => value > 2000) && round.boughtEquipment !== null && round.grenadeCount !== null) {
    return round.boughtEquipment && round.grenadeCount >= 3;
  }
  return null;
};
const isForceBuy = (round: Cs2PlayerRound): boolean | null => round.purchaseSpend === null ? null : round.purchaseSpend >= 1000 && round.purchaseSpend <= 4000;

export function calculateCs2Stats(matches: Cs2Match[], steamId: string, filters: Cs2Filters = {}) {
  const now = filters.since ?? Number.NEGATIVE_INFINITY;
  const selected = matches.filter(match =>
    new Date(match.playedAt).getTime() >= now &&
    (!filters.queue || match.queue === filters.queue) &&
    (!filters.map || filters.map === 'all' || match.map.toLowerCase() === filters.map.toLowerCase()),
  );
  const playerRounds = selected.flatMap(match => match.rounds.map(round => ({ match, round, player: round.players.find(player => player.steamId === steamId) })).filter(row => row.player));
  const rows = playerRounds as { match: Cs2Match; round: Cs2Round; player: Cs2PlayerRound }[];
  const entryCount = rows.filter(row => row.player.firstKill).length;
  const baitCount = rows.filter(row => row.player.firstDeath).length;
  const duelCount = entryCount + baitCount;
  const categories = (predicate: (row: typeof rows[number]) => boolean | null) => {
    const subset = rows.filter(row => predicate(row) === true);
    const wins = subset.filter(row => row.player.wonRound).length;
    return { played: subset.length, wins, winRate: subset.length ? wins / subset.length : null };
  };
  const eco = categories(row => row.player.hasOnlyPistols === null || row.player.purchaseSpend === null ? null : row.player.hasOnlyPistols && row.player.purchaseSpend < 1000);
  const forceBuy = categories(row => isForceBuy(row.player));
  const fullBuy = categories(row => isFullBuy(row.player));
  const damage = rows.reduce((sum, row) => sum + row.player.damage, 0);
  const headshotKills = rows.reduce((sum, row) => sum + (row.player.headshotKills ?? 0), 0);
  const kills = rows.reduce((sum, row) => sum + row.player.kills, 0);
  const kastRows = rows.filter(row => row.player.survived !== undefined && row.player.survived !== null);
  const kastCount = kastRows.filter(({ player }) => player.kills > 0 || (player.assists ?? 0) > 0 || player.survived === true || player.traded === true).length;
  const sideStats = (side: 'CT' | 'T') => {
    const subset = rows.filter(row => row.player.side === side);
    const wins = subset.filter(row => row.player.wonRound).length;
    return { played: subset.length, wins, winRate: subset.length ? wins / subset.length : null };
  };
  const weaponMap = new Map<string, { buys: number; kills: number; damage: number; rounds: number }>();
  for (const { player } of rows) {
    for (const [weapon, purchased] of Object.entries(player.weaponPurchased)) {
      if (!purchased) continue;
      const current = weaponMap.get(weapon) ?? { buys: 0, kills: 0, damage: 0, rounds: 0 };
      current.buys += 1;
      current.kills += player.weaponKills[weapon] ?? 0;
      current.damage += player.weaponDamage[weapon] ?? 0;
      current.rounds += 1;
      weaponMap.set(weapon, current);
    }
  }
  const weapons = [...weaponMap.entries()].map(([name, value]) => ({ name, ...value, averageDamagePerRound: value.rounds ? value.damage / value.rounds : 0, killsPerBuy: value.buys ? value.kills / value.buys : 0 })).sort((a, b) => b.buys - a.buys);
  const pistolRounds = categories(row => row.round.number === 1 || row.round.number === 13);
  const secondAfterPistol = categories(row => {
    const pistolNumber = row.round.number === 2 ? 1 : row.round.number === 14 ? 13 : 0;
    if (!pistolNumber) return false;
    const pistol = row.match.rounds.find(round => round.number === pistolNumber)?.players.find(player => player.steamId === steamId);
    return pistol?.wonRound === true;
  });
  const teammateRounds = new Map<string, { rounds: number; wins: number }>();
  for (const { player } of rows) for (const id of new Set(player.teammates.filter(id => id !== steamId))) {
    const current = teammateRounds.get(id) ?? { rounds: 0, wins: 0 };
    current.rounds += 1; current.wins += Number(player.wonRound); teammateRounds.set(id, current);
  }
  const premade = rows.filter(row => row.match.wasPremade === true);
  const solo = rows.filter(row => row.match.wasPremade === false);
  const winRate = (subset: typeof rows) => subset.length ? subset.filter(row => row.player.wonRound).length / subset.length : null;
  return {
    matchCount: selected.length,
    roundCount: rows.length,
    entryCount,
    baitCount,
    entryRate: duelCount ? entryCount / duelCount : null,
    eco,
    forceBuy,
    fullBuy,
    adr: rows.length ? damage / rows.length : null,
    headshotRate: kills ? headshotKills / kills : null,
    headshotKills,
    kills,
    kastRate: kastRows.length ? kastCount / kastRows.length : null,
    tradeKills: rows.reduce((sum, row) => sum + (row.player.tradeKills ?? 0), 0),
    sides: { ct: sideStats('CT'), t: sideStats('T') },
    weapons: weapons.slice(0, 3),
    weaponEfficiencyTop3: [...weapons].filter(weapon => weapon.buys > 0).sort((a, b) => b.killsPerBuy - a.killsPerBuy).slice(0, 3),
    mostOverpricedWeapon: [...weapons].filter(weapon => weapon.buys >= 3).sort((a, b) => a.killsPerBuy - b.killsPerBuy)[0] ?? null,
    pistolRounds,
    secondAfterPistol,
    premadeWinRate: winRate(premade),
    soloWinRate: winRate(solo),
    teammateRounds: [...teammateRounds.entries()].map(([id, value]) => ({ steamId: id, ...value, winRate: value.rounds ? value.wins / value.rounds : null })).sort((a, b) => b.rounds - a.rounds),
  };
}
