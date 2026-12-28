import { Chess, type PieceSymbol, type Square } from 'chess.js';
import type { ReviewMove, Quality } from './chess-review';
import { evaluationLabel } from './chess-evaluation';

const pieces: Record<PieceSymbol,[string,string,string,string]> = {
  p:['pion','piona','pawn','pawn'], n:['skoczek','skoczka','knight','knight'],
  b:['goniec','gońca','bishop','bishop'], r:['wieża','wieżę','rook','rook'],
  q:['hetman','hetmana','queen','queen'], k:['król','króla','king','king']
};
const reasons: Record<Quality,[string,string]> = {
  brilliant:['Poświęcenie zachowuje wartość pozycji mimo możliwej straty materiału.','The sacrifice preserves the position’s value despite the material offer.'],
  great:['Ten ruch ma wyraźną przewagę nad kolejną linią silnika.','This move stands out from the engine’s next line.'],
  book:['Pozycja występuje w bibliotece debiutowej.','The position occurs in the opening library.'],
  best:['Silnik wskazał ten ruch jako najlepszy.','The engine selected this as its best move.'],
  excellent:['Ocena pozostaje bardzo bliska najlepszej linii.','The evaluation stays very close to the best line.'],
  good:['Ruch zachowuje większość wartości pozycji.','The move retains most of the position’s value.'],
  inaccuracy:['Ruch oddaje część szans w porównaniu z najlepszą linią.','The move gives up some chances compared with the best line.'],
  mistake:['Ocena pogarsza się wyraźnie względem najlepszej linii.','The evaluation drops noticeably compared with the best line.'],
  blunder:['Ruch powoduje dużą stratę w ocenie pozycji.','The move causes a large drop in the position’s evaluation.']
};

export function explainMove(move: ReviewMove, beforeFen: string, pl: boolean): string[] {
  const lines = [reasons[move.quality][pl?0:1]];
  try {
    const before = new Chess(beforeFen), after = new Chess(move.fen);
    const played = before.get(move.from as Square);
    if (!played) return lines;
    const piece = pieces[played.type][pl?0:2];
    const captured = before.get(move.to as Square) || (/^[a-h]x[a-h]/.test(move.san) && played.type==='p' ? {type:'p' as const} : undefined);
    if (move.san.startsWith('O-O')) lines.push(pl?'Roszada przestawia króla i wieżę.':'Castling relocates the king and rook.');
    else if (captured) lines.push(pl?`${piece[0].toUpperCase()+piece.slice(1)} z ${move.from} bije ${pieces[captured.type][1]} na ${move.to}.`:`The ${piece} from ${move.from} captures the ${pieces[captured.type][3]} on ${move.to}.`);
    else lines.push(pl?`${piece[0].toUpperCase()+piece.slice(1)} przechodzi z ${move.from} na ${move.to}.`:`The ${piece} moves from ${move.from} to ${move.to}.`);
    if (after.isCheckmate()) lines.push(pl?'Ruch daje mata.':'The move delivers checkmate.');
    else if (after.isCheck()) lines.push(pl?'Ruch daje szacha i wymaga odpowiedzi na zagrożenie króla.':'The move gives check, so the king must be protected.');
    const targets = after.board().flat().filter(p=>p && p.color!==move.color && p.type!=='k' &&
      after.attackers(p.square,move.color).includes(move.to as Square) && !before.attackers(p.square,move.color).includes(move.from as Square));
    if (targets.length) {
      const list = targets.slice(0,3).map(p=>`${pieces[p!.type][pl?1:3]} (${p!.square})`).join(', ');
      lines.push(pl?`Z pola ${move.to} atakuje ${list}.`:`From ${move.to} it attacks ${list}.`);
    }
    const center = (['d4','e4','d5','e5'] as Square[]).filter(s=>after.isAttacked(s,move.color) && !before.isAttacked(s,move.color));
    if (center.length) lines.push(pl?`Strona zyskuje kontrolę nad ${center.join(', ')} w centrum.`:`The side gains control of central squares ${center.join(', ')}.`);
    if (move.best && move.best!==move.uci) {
      try {
        const best = new Chess(beforeFen).move({from:move.best.slice(0,2),to:move.best.slice(2,4),promotion:move.best[4] || 'q'});
        lines.push(pl?`Alternatywa silnika to ${best.san}.`:`The engine’s alternative is ${best.san}.`);
      } catch { /* The stored line may not contain a legal alternative. */ }
    }
    if (move.beforeCp !== undefined && move.afterCp !== undefined) {
      lines.push(pl?`Ocena z perspektywy wykonującego ruch zmienia się z ${evaluationLabel(move.beforeCp)} na ${evaluationLabel(move.afterCp)}.`:`From the mover’s perspective, the evaluation changes from ${evaluationLabel(move.beforeCp)} to ${evaluationLabel(move.afterCp)}.`);
    }
  } catch { /* A partial saved review still has its category explanation. */ }
  return lines;
}
