import { isMaterialWinningSacrifice, isSacrifice } from './chess-engine';
import { classifyMove, winDiff, type ReviewMove } from './chess-review';

// Reuse stored engine scores when only the classification rules change.
export function regradeMoves(moves: ReviewMove[], initialFen: string): ReviewMove[] {
  return moves.map((move,i) => {
    if (move.beforeCp === undefined || move.afterCp === undefined) return move;
    const beforeFen = i ? moves[i-1].fen : initialFen;
    const materialGain=isMaterialWinningSacrifice(beforeFen,move.fen,move.color,move.to,moves[i+1]?.best ?? '');
    const offered = materialGain || (winDiff(move.beforeCp,move.afterCp) <= 2 &&
      isSacrifice(beforeFen,move.fen,'',move.color,move.to));
    if (move.quality === 'book' && !offered) return move;
    const quality = classifyMove(move.beforeCp,move.afterCp,move.uci,move.best,move.secondCp ?? null,offered,materialGain);
    return {...move,quality};
  });
}
