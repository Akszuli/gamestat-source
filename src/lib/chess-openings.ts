import type { ReviewMove } from './chess-review';

type OpeningBook = Record<string,string>;
let loading: Promise<OpeningBook | null> | undefined;

export function loadOpeningBook(): Promise<OpeningBook | null> {
  if (!loading) loading = fetch('/chess-opening-positions.json', { signal: AbortSignal.timeout(15000) })
    .then(response => { if (!response.ok) throw new Error('Opening book unavailable'); return response.json() as Promise<OpeningBook>; })
    .catch(() => { loading = undefined; return null; });
  return loading;
}

export function markBookMoves(moves: ReviewMove[], initialFen: string, book: OpeningBook | null): ReviewMove[] {
  if (!book || !initialFen.startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -')) return moves;
  let inBook = true;
  return moves.map((move,index) => {
    const key = move.fen.split(' ').slice(0,4).join(' ');
    inBook = inBook && index < 40 && Object.prototype.hasOwnProperty.call(book,key);
    return inBook && move.quality !== 'brilliant' ? {...move,quality:'book'} : move;
  });
}
