import { winChance, type ReviewMove } from './chess-review';

/** Evaluations stored on a move are from the moving side's perspective. */
export function whiteEvaluation(move: ReviewMove | undefined, before = false): number | null {
  if (!move) return null;
  const score = before ? move.beforeCp : move.afterCp;
  if (typeof score === 'number' && Number.isFinite(score)) return move.color === 'w' ? score : -score;
  if (!before && Number.isFinite(move.whiteChance)) {
    const probability = Math.max(0.000001,Math.min(0.999999,move.whiteChance/100));
    return Math.max(-10000,Math.min(10000,Math.log(probability/(1-probability))/0.00368208));
  }
  return null;
}

export function evaluationLabel(cp: number | null): string {
  if (cp === null) return '—';
  const sign = cp < -0.5 ? '−' : cp > 0.5 ? '+' : '';
  if (Math.abs(cp) >= 9000) return sign+'M'+Math.max(1,Math.round((10000-Math.abs(cp))/100));
  return sign+(Math.abs(cp)/100).toFixed(2);
}

export function whiteShare(cp: number | null): number {
  return cp === null ? 50 : Math.max(2,Math.min(98,winChance(cp)));
}
