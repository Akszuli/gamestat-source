import type { ReviewMove } from './chess-review';

import openingPositions from '../../public/chess-opening-positions.json';

type OpeningBook = Record<string,string>;
// Bundle the opening positions with the review so a separate request cannot fail.
export function loadOpeningBook(): Promise<OpeningBook> {
  return Promise.resolve(openingPositions as OpeningBook);
}

export function markBookMoves(moves: ReviewMove[], initialFen: string, book: OpeningBook | null): ReviewMove[] {
  if (!book || !initialFen.startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -')) return moves;
  let opening = true;
  return moves.map((move,index) => {
    const key = move.fen.split(' ').slice(0,4).join(' ');
    const known = index < 40 && Object.prototype.hasOwnProperty.call(book,key);
    // Early, sound development can transpose into theory beyond the stored lines.
    const home = move.color === 'w' ? '1' : '8';
    const pawnHome = move.color === 'w' ? '2' : '7';
    const development = /^O-O(?:-O)?[+#]?$/.test(move.san) ||
      (/^[NB]/.test(move.san) && move.from[1] === home) ||
      (/^[bcdefg]/.test(move.san) && move.from[1] === pawnHome);
    const inferred = opening && index < 12 && development &&
      (move.winDiff ?? Infinity) < 2 && Math.abs(move.beforeCp ?? Infinity) <= 150;
    const bookMove = known || inferred;
    if (!bookMove) opening = false;
    return bookMove && move.quality !== 'brilliant' ? {...move,quality:'book'} : move;
  });
}
