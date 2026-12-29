import { Chess, type PieceSymbol, type Square } from 'chess.js';
import type { ReviewMove, Quality } from './chess-review';

const pieces: Record<PieceSymbol,[string,string,string,string]> = {
  p:['pion','piona','pawn','pawn'], n:['skoczek','skoczka','knight','knight'],
  b:['goniec','gońca','bishop','bishop'], r:['wieża','wieżę','rook','rook'],
  q:['hetman','hetmana','queen','queen'], k:['król','króla','king','king']
};
const reasons: Record<Quality,[string,string]> = {
  brilliant:['Genialny: silnik potwierdza, że ofiara ma konkretną rekompensatę i jest właściwą kontynuacją w tej pozycji.','Brilliant: the engine confirms the sacrifice has concrete compensation and is the right continuation here.'],
  great:['Świetny: to jedyna kontynuacja, która utrzymuje pozycję; kolejne kandydaty wyraźnie ustępują.','Great: this is the only continuation that holds the position; the next candidates fall clearly short.'],
  book:['Książkowy: ruch należy do teorii debiutowej. Zgodne z teorią ruchy mogą prowadzić do różnych planów, więc nie ma tu jednej obowiązkowej odpowiedzi silnika.','Book: this move is part of opening theory. Sound theoretical moves can lead to different plans, so there is no single forced engine choice here.'],
  best:['Najlepszy: silnik wybiera ten ruch jako najdokładniejszy sposób wykorzystania pozycji.','Best: the engine selects this move as the most precise way to use the position.'],
  excellent:['Bardzo dobry: zachowuje niemal cały potencjał pozycji i wspiera aktywność figur.','Excellent: it keeps nearly all of the position’s potential and supports piece activity.'],
  good:['Dobry: ruch zachowuje większość wartości pozycji i rozwija czytelny plan gry.','Good: it keeps most of the position’s value and advances a clear plan.'],
  inaccuracy:['Niedokładność: idea ruchu może być sensowna, ale zostawia przeciwnikowi konkretną możliwość poprawy ustawienia lub tempa.','Inaccuracy: the idea can be sensible, but it gives the opponent a concrete chance to improve their position or gain a tempo.'],
  mistake:['Błąd: ruch ułatwia przeciwnikowi ważną odpowiedź i utrudnia realizację własnego planu.','Mistake: the move makes an important reply easier for the opponent and hampers your own plan.'],
  blunder:['Poważny błąd: po tym ruchu przeciwnik może wykorzystać poważną słabość lub zdobyć materiał.','Blunder: after this move, the opponent can exploit a major weakness or win material.']
};

const squares = 'abcdefgh'.split('').flatMap(file => '12345678'.split('').map(rank => `${file}${rank}` as Square));

export function explainMove(move: ReviewMove, beforeFen: string, pl: boolean): string[] {
  const lines = [reasons[move.quality][pl?0:1]];
  try {
    const before = new Chess(beforeFen), after = new Chess(move.fen);
    const played = before.get(move.from as Square);
    if (!played) return lines;
    const mover = move.color;
    const opponent = mover === 'w' ? 'b' : 'w';
    const piece = pieces[played.type][pl?0:2];
    const captured = before.get(move.to as Square) || (/^[a-h]x[a-h]/.test(move.san) && played.type==='p' ? {type:'p' as const} : undefined);

    if (/^O-O/.test(move.san)) {
      lines.push(pl?'Roszada usuwa króla ze środkowych pól i od razu włącza wieżę do gry.':'Castling moves the king away from the central files and brings a rook into play.');
    } else if (captured) {
      lines.push(pl?`${piece[0].toUpperCase()+piece.slice(1)} z ${move.from} zbija ${pieces[captured.type][1]} na ${move.to}, zamieniając tę ideę na konkretną zmianę materiału.`:`The ${piece} from ${move.from} captures the ${pieces[captured.type][3]} on ${move.to}, turning the idea into a concrete material change.`);
    } else if (move.san.includes('=')) {
      lines.push(pl?`Pion dochodzi do pola ${move.to} i awansuje, tworząc nową figurę.`:`The pawn reaches ${move.to} and promotes into a new piece.`);
    } else {
      lines.push(pl?`${piece[0].toUpperCase()+piece.slice(1)} przechodzi z ${move.from} na ${move.to} i zmienia kontrolę nad ważnymi polami.`:`The ${piece} moves from ${move.from} to ${move.to}, changing control of important squares.`);
    }

    if ((played.type==='n'||played.type==='b') && move.from[1] === (mover==='w'?'1':'8')) {
      lines.push(pl?`Rozwija ${piece} z pola startowego, dzięki czemu figura wchodzi do gry i może wspierać kolejne działania.`:`It develops the ${piece} from its starting square, bringing the piece into play to support the next actions.`);
    }

    if (after.isCheckmate()) lines.push(pl?'Ruch kończy partię matem; przeciwnik nie ma legalnej obrony.':'The move ends the game with checkmate; the opponent has no legal defense.');
    else if (after.isCheck()) lines.push(pl?'Ruch daje szacha, więc przeciwnik musi najpierw odpowiedzieć na bezpośrednie zagrożenie króla.':'The move gives check, so the opponent must first answer the direct threat to the king.');

    const newlyAttacked = after.board().flat().filter(p=>p && p.color===opponent && p.type!=='k' &&
      after.attackers(p.square,mover).includes(move.to as Square) && !before.attackers(p.square,mover).includes(move.from as Square));
    if (newlyAttacked.length) {
      const targets = newlyAttacked.slice(0,3).map(p=>`${pieces[p!.type][pl?1:3]} (${p!.square})`).join(', ');
      const majorTarget = newlyAttacked.some(p=>p!.type==='q'||p!.type==='r');
      lines.push(pl
        ? majorTarget ? `Figura tworzy bezpośrednie zagrożenie dla ${targets}; przeciwnik musi się nim zająć, co może odebrać mu tempo.` : `Z pola ${move.to} naciska teraz na ${targets}, ograniczając przeciwnikowi swobodę ustawienia.`
        : majorTarget ? `The piece creates a direct threat against ${targets}; the opponent must address it, which can cost them a tempo.` : `From ${move.to}, it now pressures ${targets}, limiting the opponent’s freedom to develop.`);
    }

    const newlyDefended = after.board().flat().filter(p=>p && p.color===mover && p.type!=='k' && p.square!==move.to &&
      after.attackers(p.square,mover).includes(move.to as Square) && !before.attackers(p.square,mover).includes(move.from as Square));
    if (newlyDefended.length) {
      const targets = newlyDefended.slice(0,2).map(p=>`${pieces[p!.type][pl?1:3]} (${p!.square})`).join(', ');
      lines.push(pl?`Nowe ustawienie wspiera też ${targets}, więc te figury są lepiej zabezpieczone.`:`The new placement also supports ${targets}, leaving those pieces better defended.`);
    }

    const center = (['d4','e4','d5','e5'] as Square[]).filter(s=>after.isAttacked(s,mover) && !before.isAttacked(s,mover));
    if (center.length) lines.push(pl?`Zwiększa kontrolę nad centrum, szczególnie nad polami ${center.join(', ')}; ułatwia to rozwój i ogranicza aktywność figur przeciwnika.`:`It increases central control, especially over ${center.join(', ')}, supporting development and restricting the opponent’s pieces.`);

    const newControlSquares = squares.filter(square=>after.attackers(square,mover).includes(move.to as Square) && !before.attackers(square,mover).includes(move.from as Square));
    if (newControlSquares.length) {
      const controlled = newControlSquares.slice(0,4).join(', ')+(newControlSquares.length>4?(pl?' i inne':' and others'):'');
      lines.push(pl?`Z pola ${move.to} figura obejmuje kontrolą nowe pola (${controlled}), co wspiera jej aktywność i daje więcej możliwości w kolejnych ruchach.`:`From ${move.to}, the piece now controls new squares (${controlled}), improving its activity and creating more options for the next moves.`);
    }

    const relieved = before.board().flat().filter(p=>p && p.color===mover && p.type!=='k' && p.square!==move.from &&
      before.isAttacked(p.square,opponent) && !after.isAttacked(p.square,opponent));
    if (relieved.length) {
      const targets = relieved.slice(0,2).map(p=>`${pieces[p!.type][pl?1:3]} (${p!.square})`).join(', ');
      lines.push(pl?`Ruch ogranicza atak na ${targets} i zmniejsza presję na własne figury.`:`The move reduces the attack on ${targets} and relieves pressure on your pieces.`);
    }

    if (move.quality!=='book' && move.best && move.best!==move.uci) {
      try {
        const best = new Chess(beforeFen).move({from:move.best.slice(0,2),to:move.best.slice(2,4),promotion:move.best[4] || 'q'});
        lines.push(pl?`Inną kandydaturą silnika było ${best.san}; zagrany ruch lepiej realizuje wskazany plan.`:`The engine also considered ${best.san}; the played move follows the selected plan more closely.`);
      } catch { /* The stored line may not contain a legal alternative. */ }
    }
  } catch { /* A partial saved review still has its category explanation. */ }
  return lines;
}
