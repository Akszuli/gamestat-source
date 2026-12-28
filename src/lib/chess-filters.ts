import type { ChessGame, SavedReview } from './chess-review-cache';
import { sideAccuracy } from './chess-review';

export type ChessPeriod = 'today' | 'week' | 'month' | 'all';
export type ChessFilters = { period: ChessPeriod; opponent: string; min: string; max: string; brilliant: boolean };
export const emptyChessFilters: ChessFilters = { period:'all', opponent:'', min:'', max:'', brilliant:false };

export function periodStart(period: ChessPeriod, now = new Date()): number {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (period === 'week') date.setDate(date.getDate() - (date.getDay() + 6) % 7);
  if (period === 'month') date.setDate(1);
  return period === 'all' ? 0 : date.getTime();
}

export function chessOpponent(game: ChessGame, viewer: string): string {
  const name = viewer.trim().toLowerCase();
  if (game.white.name.toLowerCase() === name) return game.black.name;
  if (game.black.name.toLowerCase() === name) return game.white.name;
  return '';
}

export function matchesChessFilters(game: ChessGame, viewer: string, filters: ChessFilters, review?: SavedReview, now = new Date()): boolean {
  if (game.date < periodStart(filters.period, now)) return false;
  if (filters.opponent && !chessOpponent(game, viewer).toLowerCase().includes(filters.opponent.trim().toLowerCase())) return false;
  if (!filters.brilliant && filters.min === '' && filters.max === '') return true;
  if (!review) return false;
  const color = game.white.name.toLowerCase() === viewer.trim().toLowerCase() ? 'w' : game.black.name.toLowerCase() === viewer.trim().toLowerCase() ? 'b' : null;
  if (!color) return false;
  const accuracy = sideAccuracy(review.moves, color);
  if (filters.brilliant && !review.moves.some(move => move.color === color && move.quality === 'brilliant')) return false;
  if ((filters.min !== '' || filters.max !== '') && accuracy === null) return false;
  return (filters.min === '' || accuracy! >= Number(filters.min)) && (filters.max === '' || accuracy! <= Number(filters.max));
}
