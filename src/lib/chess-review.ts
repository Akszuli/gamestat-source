import type { Color } from 'chess.js';

export const qualities = ['brilliant','best','excellent','good','inaccuracy','mistake','blunder'] as const;
export type Quality = typeof qualities[number];
export type ReviewMove = {
  san: string;
  uci: string;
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

// A single game cannot establish a player's rating. This is the conventional
// result-based performance estimate against the opponent's published rating.
export function resultPerformance(opponentRating: number, score: number): number | null {
  if (!Number.isFinite(opponentRating) || opponentRating <= 0) return null;
  const boundedScore = Math.max(0.1, Math.min(0.9, score));
  return Math.max(100, Math.min(2900, Math.round(opponentRating + 400 * Math.log10(boundedScore / (1 - boundedScore)))));
}
