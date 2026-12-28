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

// Require the offered piece itself to be captured. Resolve legal recaptures on
// that square before calling it a material sacrifice, so equal trades do not count.
export function isSacrifice(beforeFen: string, afterFen: string, reply: string, color: 'w'|'b', target: string): boolean {
  if (!reply || reply.length < 4 || reply.slice(2,4) !== target) return false;
  try {
    const before = new Chess(beforeFen);
    const after = new Chess(afterFen);
    const capture = after.move({from:reply.slice(0,2),to:reply.slice(2,4),promotion:reply[4] || 'q'});
    if (!capture.captured) return false;
    const exchange = (position: Chess, depth: number): number => {
      const current = balance(position,color);
      if (!depth) return current;
      const maximizing = position.turn() === color;
      let best = current;
      for (const move of position.moves({verbose:true})) {
        if (!move.captured || move.to !== target) continue;
        const next = new Chess(position.fen());
        next.move({from:move.from,to:move.to,promotion:move.promotion || 'q'});
        const value = exchange(next,depth-1);
        best = maximizing ? Math.max(best,value) : Math.min(best,value);
      }
      return best;
    };
    return exchange(after,6) < balance(before,color);
  } catch { return false; }
}
