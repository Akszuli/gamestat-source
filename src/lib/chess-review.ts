import type { Color } from 'chess.js';

export const qualities = ['brilliant','great','book','best','excellent','good','inaccuracy','mistake','blunder'] as const;
export type Quality = typeof qualities[number];
export type ReviewMove = {
  san: string;
  uci: string;
  best: string;
  color: Color;
  quality: Quality;
  accuracy: number;
  whiteChance: number;
  from: string;
  to: string;
  fen: string;
  beforeCp?: number;
  afterCp?: number;
  secondCp?: number | null;
  winDiff?: number;
  critical?: boolean;
  ply?: number;
};

export function normalizeScore(score: {type: 'cp'|'mate'; value: number}): number {
  const cp = score.type === 'cp' ? score.value :
    score.value > 0 ? 10000 - score.value * 100 :
    score.value < 0 ? -10000 + Math.abs(score.value) * 100 : -10000;
  return Math.max(-10000, Math.min(10000, cp));
}

export function winChance(cp: number): number {
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-10000, Math.min(10000, cp)))) - 1);
}

export function winDiff(before: number, after: number): number {
  return Math.max(0, winChance(before) - winChance(after));
}

export function moveAccuracy(before: number, after: number): number {
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * winDiff(before, after)) - 3.1669));
}

export function classifyMove(before: number, after: number, played: string, best: string, second: number | null, sacrifice: boolean): Quality {
  const drop = played === best ? 0 : winDiff(before, after);
  if (played === best && sacrifice && second !== null && before - second >= 180 &&
      drop <= 1 && before >= -150 && before <= 450) return 'brilliant';
  if (played === best && second !== null && before - second >= 180 && before >= -150 && before <= 450) return 'great';
  if (played === best) return 'best';
  if (drop >= 20) return 'blunder';
  if (drop >= 10) return 'mistake';
  if (drop >= 5) return 'inaccuracy';
  if (drop <= 0.8) return 'excellent';
  return 'good';
}

function weightedCaps(moves: ReviewMove[], color: Color): number | null {
  const side = moves.filter(m => m.color === color);
  if (!side.length) return null;
  const included = side.filter(m => !(m.quality === 'book' && (m.ply ?? 0) < 6 && (m.winDiff ?? Infinity) < 2));
  // An all-book game has no scored moves after the opening exclusion.
  if (!included.length) return null;
  let sum = 0, weight = 0;
  for (const move of included) {
    const w = move.critical ? 1.5 : 1;
    sum += move.accuracy * w;
    weight += w;
  }
  return sum / weight;
}

export function sideAccuracy(moves: ReviewMove[], color: Color): number | null {
  const caps = weightedCaps(moves,color);
  return caps === null ? null : Math.round(caps * 10) / 10;
}

export function ratingBreakdown(moves: ReviewMove[], color: Color, whiteRating: number, blackRating: number) {
  const caps = weightedCaps(moves, color);
  const own = color === 'w' ? whiteRating : blackRating;
  const opponent = color === 'w' ? blackRating : whiteRating;
  if (caps === null || !Number.isFinite(own) || !Number.isFinite(opponent) || own <= 0 || opponent <= 0) return null;
  const base = 0.65 * own + 0.35 * opponent;
  const expected = 50 + (base - 800) * 0.02;
  const baseElo = Math.max(100, Math.min(3200, base + (caps - expected) * 32));
  const brilliant = moves.filter(m => m.color === color && m.quality === 'brilliant').length;
  const finalElo = Math.round(baseElo + Math.min(brilliant * 150, 400));
  return { caps, baseElo, brilliant, finalElo };
}

export function qualityPerformance(moves: ReviewMove[], color: Color, whiteRating: number, blackRating: number): number | null {
  return ratingBreakdown(moves,color,whiteRating,blackRating)?.finalElo ?? null;
}
