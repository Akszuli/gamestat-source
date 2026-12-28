import type { Color } from 'chess.js';

export const qualities = ['brilliant','book','best','excellent','good','inaccuracy','mistake','blunder'] as const;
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
};

export function winChance(cp: number): number {
  return 100 / (1 + Math.exp(-0.00368208 * Math.max(-10000, Math.min(10000, cp))));
}

export function moveAccuracy(before: number, after: number): number {
  const drop = Math.max(0, winChance(before) - winChance(after));
  if (drop < 0.01) return 100;
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * drop) - 3.1669));
}

export function classifyMove(before: number, after: number, played: string, best: string): Quality {
  if (played === best) return 'best';
  const drop = Math.max(0, winChance(before) - winChance(after));
  if (drop >= 20) return 'blunder';
  if (drop >= 10) return 'mistake';
  if (drop >= 5) return 'inaccuracy';
  if (drop <= 0.8) return 'excellent';
  return 'good';
}

export function sideAccuracy(moves: ReviewMove[], color: Color): number | null {
  const scores = moves.filter(move => move.color === color).map(move => move.accuracy);
  if (!scores.length) return null;
  const mean = scores.reduce((a,b) => a+b, 0) / scores.length;
  const harmonic = scores.length / scores.reduce((a,b) => a + 1 / Math.max(0.01,b), 0);
  return Math.round((mean + harmonic) / 2 * 10) / 10;
}

// An estimate of the quality of this game's moves, independent of player rating and result.
export function qualityPerformance(moves: ReviewMove[], color: Color): number | null {
  const side = moves.filter(move => move.color === color);
  const accuracy = sideAccuracy(moves,color);
  if (!side.length || accuracy === null) return null;
  const weights: Record<Quality,number> = {
    brilliant:100, book:90, best:100, excellent:94, good:80, inaccuracy:55, mistake:25, blunder:0
  };
  const quality = side.reduce((sum,move) => sum + weights[move.quality],0) / side.length;
  const combined = accuracy * 0.65 + quality * 0.35;
  const confidence = Math.min(1, side.length / 25);
  const adjusted = combined * confidence + 65 * (1 - confidence);
  return Math.max(100,Math.min(3200,Math.round(100 + 3100 * Math.pow(adjusted / 100, 2.2))));
}
