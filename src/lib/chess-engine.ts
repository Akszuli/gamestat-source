import { Chess } from 'chess.js';
import { normalizeScore } from './chess-review';

// UCI reports scores from the side to move. Only compare lines at the same depth.
export type EngineResult = { score: number; best: string; second: number | null };
type Line = { score: number; move: string };

export class MultiPvCollector {
  private depths = new Map<number,Map<number,Line>>();
  add(line: string) {
    if (!line.startsWith('info ') || /\b(?:lowerbound|upperbound)\b/.test(line)) return;
    const depth = line.match(/\bdepth (\d+)/);
    const pv = line.match(/\bmultipv (\d+)/);
    const score = line.match(/\bscore (cp|mate) (-?\d+)/);
    const move = line.match(/\bpv ([a-h][1-8][a-h][1-8][qrbn]?)/);
    if (!depth || !pv || !score || !move) return;
    const d = Number(depth[1]), n = Number(pv[1]);
    if (n > 2) return;
    const lines = this.depths.get(d) || new Map<number,Line>();
    lines.set(n,{score:normalizeScore({type:score[1] as 'cp'|'mate',value:Number(score[2])}),move:move[1]});
    this.depths.set(d,lines);
  }
  result(best: string, fen: string): EngineResult {
    const depths = [...this.depths.keys()].sort((a,b)=>b-a);
    const matching = depths.map(d=>this.depths.get(d)!).filter(lines=>lines.get(1)?.move===best);
    const latest = matching[0];
    const first = latest?.get(1);
    if (first) return {score:first.score,best,second:latest?.get(2)?.score ?? null};
    const chess = new Chess(fen);
    if (chess.isCheckmate()) return {score:-10000,best:'',second:null};
    if (chess.isStalemate() || chess.isInsufficientMaterial() || chess.isDraw()) return {score:0,best:'',second:null};
    throw new Error('Missing engine score');
  }
}

const values: Record<string,number> = {p:1,n:3,b:3,r:5,q:9,k:0};
function balance(chess: Chess, color: 'w'|'b') {
  return chess.board().flat().reduce((sum,piece)=>sum+(piece ? values[piece.type]*(piece.color===color?1:-1) : 0),0);
}

// Test the offer itself, including offers the opponent declines. A later
// recapture can be the point of the combination, so it must not erase the offer.
export function isSacrifice(beforeFen: string, afterFen: string, reply: string, color: 'w'|'b', target: string): boolean {
  try {
    const before = new Chess(beforeFen);
    const after = new Chess(afterFen);
    const offered = after.get(target as import('chess.js').Square);
    if (!offered || offered.color !== color || after.turn() === color) return false;
    const baseline = balance(before,color);
    const captures = after.moves({verbose:true}).filter(move => move.captured && move.to === target);
    // Prefer the engine's reply when it captures the offer, but also check
    // legal captures when the opponent chose a different continuation.
    captures.sort((a,b)=>Number(b.from+b.to === reply.slice(0,4))-Number(a.from+a.to === reply.slice(0,4)));
    return captures.some(capture => {
      const next = new Chess(afterFen);
      next.move({from:capture.from,to:capture.to,promotion:capture.promotion || 'q'});
      return balance(next,color) < baseline;
    });
  } catch { return false; }
}

/** Detect an offered piece whose capture allows a forcing immediate material gain. */
export function isMaterialWinningSacrifice(beforeFen: string, afterFen: string, color: 'w'|'b', target: string, reply: string): boolean {
  try {
    const before = new Chess(beforeFen), after = new Chess(afterFen);
    const offered = after.get(target as import('chess.js').Square);
    if (!offered || offered.color !== color || after.turn() === color) return false;
    // A move that simply takes a piece is not a sacrifice of the moved piece.
    if (before.get(target as import('chess.js').Square)?.color === (color === 'w' ? 'b' : 'w')) return false;
    const starting = balance(before,color);
    const capture = after.moves({verbose:true}).find(move=>move.captured && move.to===target && move.from+move.to===reply.slice(0,4));
    if (!capture) return false;
    const position = new Chess(afterFen);
    position.move({from:capture.from,to:capture.to,promotion:capture.promotion||'q'});
    for (const answer of position.moves({verbose:true}).filter(move=>move.captured)) {
      const continuation=new Chess(position.fen());
      continuation.move({from:answer.from,to:answer.to,promotion:answer.promotion||'q'});
      if (balance(continuation,color)>starting) return true;
    }
  } catch { return false; }
  return false;
}
