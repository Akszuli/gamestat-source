'use client';

import { Chess, type Color } from 'chess.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, BarChart3, X, RotateCcw } from 'lucide-react';
import type { AccountRole } from './RoleBadge';
import type { Language } from '../lib/i18n';
import { classifyMove, moveAccuracy, qualities, qualityPerformance, ratingBreakdown, sideAccuracy, winChance, winDiff, type Quality, type ReviewMove } from '../lib/chess-review';
import { MultiPvCollector, isSacrifice, type EngineResult } from '../lib/chess-engine';
import { getReview, saveReview, savedReviews, type ChessGame as Game, type SavedReview } from '../lib/chess-review-cache';
import { loadOpeningBook, markBookMoves } from '../lib/chess-openings';
import { REVIEW_VERSION } from '../lib/chess-review-cache';


const names: Record<Quality, [string,string]> = {
  brilliant: ['Genialny','Brilliant'],
  great: ['Świetny','Great'],
  book: ['Książkowy','Book'],
  best: ['Najlepszy','Best'],
  excellent: ['Doskonały','Excellent'],
  good: ['Dobry','Good'],
  inaccuracy: ['Niedokładność','Inaccuracy'],
  mistake: ['Błąd','Mistake'],
  blunder: ['Poważny błąd','Blunder']
};

function parseGames(text: string): Game[] {
  return text.split(/(?=\[Event\s)/g).filter(pgn => /^\[Event\s/m.test(pgn)).flatMap(pgn => {
    try {
      const chess = new Chess();
      chess.loadPgn(pgn);
      const h = chess.getHeaders();
      if (h.Variant && h.Variant !== 'Standard' && h.Variant !== 'Chess') return [];
      const date = Date.parse((h.UTCDate || h.Date || '').replaceAll('.','-') + 'T' + (h.UTCTime || '00:00:00') + 'Z');
      return [{
        id: h.Link || pgn, pgn, date: Number.isFinite(date) ? date : 0,
        timeControl: h.TimeControl || '—',
        white: { name: h.White || 'White', rating: Number(h.WhiteElo) || 0 },
        black: { name: h.Black || 'Black', rating: Number(h.BlackElo) || 0 },
        result: h.Result || '*'
      }];
    } catch { return []; }
  });
}

function QualityIcon({ quality }: { quality: Quality }) {
  return <img className="review-quality-icon" src={'/chess-qualities/' + quality + (quality === 'great' ? '.svg' : '.png')} alt="" draggable={false}/>;
}

function EvaluationGraph({ moves }: { moves: ReviewMove[] }) {
  const points = [50, ...moves.map(move => move.whiteChance)];
  const line = points.map((chance,i) => (i * 1000 / Math.max(1,points.length-1)).toFixed(2) + ',' + (100 - chance).toFixed(2)).join(' ');
  return <div className="review-graph" aria-label="Przebieg oceny pozycji">
    <svg viewBox="0 0 1000 100" preserveAspectRatio="none" role="img">
      <path d={'M0,100 L' + line.replaceAll(' ',' L') + ' L1000,100 Z'} fill="#54534e"/>
      <line x1="0" x2="1000" y1="50" y2="50" stroke="#a9a69d" strokeWidth="1" vectorEffect="non-scaling-stroke"/>
      <polyline points={line} fill="none" stroke="#6b7766" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/>
      {moves.map((move,i) => ['mistake','blunder','brilliant','great'].includes(move.quality) &&
        <circle key={i} cx={(i+1)*1000/moves.length} cy={100-move.whiteChance} r="3" fill={move.quality==='blunder'?'#d65148':'#d99a42'} />)}
    </svg>
  </div>;
}

export default function ChessStatsPanel({ language }: { language: Language; role: AccountRole }) {
  const pl = language === 'pl';
  const [username,setUsername] = useState('');
  const [games,setGames] = useState<Game[]>([]);
  const [selected,setSelected] = useState<Game|null>(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [open,setOpen] = useState(false);
  const [started,setStarted] = useState(false);
  const [analyzing,setAnalyzing] = useState(false);
  const [progress,setProgress] = useState(0);
  const [phase,setPhase] = useState<'loading'|'analyzing'>('loading');
  const [moves,setMoves] = useState<ReviewMove[]>([]);
  const [initialFen,setInitialFen] = useState(new Chess().fen());
  const [index,setIndex] = useState(-1);
  const [preview,setPreview] = useState(false);
  const [viewer,setViewer] = useState('');
  const [historyOpen,setHistoryOpen] = useState(false);
  const [saved,setSaved] = useState<SavedReview[]>([]);
  const [cacheWarning,setCacheWarning] = useState(false);
  useEffect(() => { void savedReviews().then(setSaved); }, []);
  const workerRef = useRef<Worker|null>(null);
  const cancelRef = useRef<(() => void)|null>(null);
  const runRef = useRef(0);
  const moveListRef = useRef<HTMLDivElement|null>(null);
  useEffect(() => {
    const list = moveListRef.current;
    const active = list?.querySelector<HTMLElement>(".active");
    if (list && active) list.scrollTop += active.getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientHeight / 2 + active.clientHeight / 2;
  }, [index,started]);

  const close = () => {
    runRef.current++;
    cancelRef.current?.(); cancelRef.current = null; workerRef.current?.terminate();
    workerRef.current = null;
    setAnalyzing(false); setOpen(false); setStarted(false); setError('');
  };
  useEffect(() => () => { runRef.current++; cancelRef.current?.(); cancelRef.current = null; workerRef.current?.terminate(); }, []);
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        runRef.current++; cancelRef.current?.(); cancelRef.current = null; workerRef.current?.terminate(); workerRef.current = null;
        setAnalyzing(false); setOpen(false); setStarted(false); setPreview(false); setError('');
      }
      if (started && preview && event.key === 'ArrowLeft') { setPreview(false); setIndex(i => Math.max(-1,i-1)); return; }
      if (started && !preview && event.key === 'ArrowRight') setIndex(i => Math.min(moves.length-1,i+1));
      if (started && !preview && event.key === 'ArrowLeft') setIndex(i => Math.max(-1,i-1));
    };
    window.addEventListener('keydown',onKey);
    return () => { document.body.style.overflow = previous; window.removeEventListener('keydown',onKey); };
  },[open,started,preview,moves.length]);

  async function loadGames(event: React.FormEvent) {
    event.preventDefault();
    const clean = username.trim().toLowerCase();
    if (!/^[a-z0-9_-]{2,30}$/.test(clean)) {
      setError(pl ? 'Wpisz poprawny nick Chess.com.' : 'Enter a valid Chess.com username.'); return;
    }
    setBusy(true); setError(''); setSelected(null); setGames([]); setHistoryOpen(false);
    try {
      const response = await fetch('https://api.chess.com/pub/player/' + encodeURIComponent(clean) + '/games/archives');
      if (!response.ok) throw new Error('archive');
      const archive = await response.json() as { archives: string[] };
      const found: Game[] = [];
      for (const url of (archive.archives || []).slice(-3).reverse()) {
        const response = await fetch(url + '/pgn');
        if (response.ok) found.push(...parseGames(await response.text()));
        if (found.length >= 60) break;
      }
      found.sort((a,b) => b.date-a.date);
      setGames(found.slice(0,60));
      if (!found.length) setError(pl ? 'Brak dostępnych partii standardowych.' : 'No standard games found.');
    } catch { setError(pl ? 'Nie udało się pobrać partii. Sprawdź nick i spróbuj ponownie.' : 'Could not load games. Check the username and try again.'); }
    finally { setBusy(false); }
  }

  async function analyze(game: Game, player: string) {
    const run = ++runRef.current;
    setAnalyzing(true); setPhase('loading'); setProgress(0); setMoves([]); setError(''); setIndex(-1); setPreview(false); setCacheWarning(false);
    let worker: Worker|null = null;
    try {
      const cached = await getReview(game.id);
      if (run !== runRef.current) return;
      const bookPromise = loadOpeningBook();
      if (cached && cached.version === REVIEW_VERSION) {
        const book = await bookPromise;
        if (run !== runRef.current) return;
        setInitialFen(cached.initialFen); setMoves(markBookMoves(cached.moves,cached.initialFen,book)); setProgress(100); return;
      }
      const gameChess = new Chess();
      gameChess.loadPgn(game.pgn);
      const history = gameChess.history({ verbose: true });
      const firstFen = history[0]?.before || new Chess().fen();
      setInitialFen(firstFen);
      if (!history.length) throw new Error('empty');
      setProgress(1);
      const startEngine = async (): Promise<Worker> => {
        for (let attempt=0;attempt<2;attempt++) {
          if (run !== runRef.current) throw new Error('cancelled');
          const candidate = new Worker('/stockfish/stockfish-19-single.js');
          worker = candidate; workerRef.current = candidate;
          try {
            await new Promise<void>((resolve,reject) => {
              const channel = new MessageChannel();
              const timer = setTimeout(() => finish(new Error('startup')),150000);
              const finish = (error?: Error) => {
                clearTimeout(timer); channel.port1.close(); cancelRef.current = null;
                if (error) reject(error); else resolve();
              };
              cancelRef.current = () => finish(new Error('cancelled'));
              channel.port1.onmessage = event => {
                const percent = Number(event.data?.percent);
                if (run === runRef.current && Number.isFinite(percent)) setProgress(Math.round(Math.min(1,percent)*5));
              };
              candidate.onmessage = event => {
                if (String(event.data).includes('uciok')) finish();
              };
              candidate.onerror = () => finish(new Error('startup'));
              candidate.postMessage({progressPort:channel.port2},[channel.port2]);
              candidate.postMessage('uci');
            });
            candidate.postMessage('setoption name MultiPV value 2');
            return candidate;
          } catch (error) {
            candidate.terminate();
            if (attempt === 1 || run !== runRef.current) throw error;
          }
        }
        throw new Error('startup');
      };
      let engine = await startEngine();
      setPhase('analyzing'); setProgress(5);
      const evaluateOnce = (fen: string) => new Promise<EngineResult>((resolve,reject) => {
        const collector = new MultiPvCollector();
        const timer = setTimeout(() => finish(new Error('timeout')),60000);
        const finish = (error?: Error, best = '') => {
          clearTimeout(timer); cancelRef.current = null;
          if (error) reject(error);
          else { try { resolve(collector.result(best,fen)); } catch (e) { reject(e); } }
        };
        cancelRef.current = () => finish(new Error('cancelled'));
        engine.onmessage = event => {
          const line = String(event.data);
          if (line.startsWith('bestmove')) finish(undefined,line.split(/\s+/)[1] || '');
          else collector.add(line);
        };
        engine.onerror = () => finish(new Error('engine'));
        engine.postMessage('position fen ' + fen);
        engine.postMessage('go depth 16 movetime 1000');
      });
      const evaluate = async (fen: string) => {
        try { return await evaluateOnce(fen); }
        catch (error) {
          if (run !== runRef.current) throw error;
          engine.terminate(); engine = await startEngine();
          return evaluateOnce(fen);
        }
      };
      const scored: ReviewMove[] = [];
      let before = await evaluate(firstFen);
      for (const move of history) {
        if (run !== runRef.current) return;
        const after = await evaluate(move.after);
        // Each UCI score belongs to the side to move. The next position
        // belongs to the opponent, so negate it for the player who just moved.
        const beforePlayer = before.score;
        const afterPlayer = -after.score;
        const afterWhite = move.color === 'w' ? afterPlayer : -afterPlayer;
        const uci = move.from + move.to + (move.promotion || '');
        const diff = uci === before.best ? 0 : winDiff(beforePlayer,afterPlayer);
        const sacrifice = isSacrifice(move.before,move.after,after.best,move.color);
        const quality = classifyMove(beforePlayer,afterPlayer,uci,before.best,before.second,sacrifice);
        scored.push({
          san: move.san, uci, best: before.best, color: move.color, from: move.from, to: move.to, fen: move.after,
          quality, beforeCp:beforePlayer, afterCp:afterPlayer, secondCp:before.second,
          winDiff:diff, critical:before.second !== null && beforePlayer-before.second > 150, ply:scored.length,
          accuracy: moveAccuracy(beforePlayer,uci === before.best ? beforePlayer : afterPlayer), whiteChance: winChance(afterWhite)
        });
        before = after;
        setProgress(5 + Math.floor(scored.length / history.length * 95));
      }
      if (run === runRef.current) {
        const book = await bookPromise;
        if (run !== runRef.current) return;
        const reviewed = markBookMoves(scored,firstFen,book);
        setMoves(reviewed);
        const persisted = await saveReview({id:game.id,game,viewer:player,moves:reviewed,initialFen:firstFen});
        if (run === runRef.current) { setCacheWarning(!persisted); setSaved(await savedReviews()); }
      }
    } catch {
      if (run === runRef.current) setError(pl ? 'Nie udało się ukończyć analizy. Spróbuj ponownie.' : 'Analysis could not be completed. Please try again.');
    } finally {
      cancelRef.current = null; (worker as Worker | null)?.terminate();
      if (workerRef.current === worker) workerRef.current = null;
      if (run === runRef.current) setAnalyzing(false);
    }
  }

  useEffect(() => {
    if (!selected || !moves.length) return;
    for (const color of ['w','b'] as const) {
      const result = ratingBreakdown(moves,color,selected.white.rating,selected.black.rating);
      if (result) console.info('Chess review', {
        Gracz: color === 'w' ? selected.white.name : selected.black.name,
        CAPS_Gracza: Number(result.caps.toFixed(2)),
        Elo_Bazowe: Number(result.baseElo.toFixed(2)),
        Liczba_Genialnych: result.brilliant,
        Ostateczne_Elo: result.finalElo
      });
    }
  },[moves,selected]);

  const whiteAccuracy = useMemo(() => sideAccuracy(moves,'w'),[moves]);
  const blackAccuracy = useMemo(() => sideAccuracy(moves,'b'),[moves]);
  const flipped = !!selected && selected.black.name.toLowerCase() === viewer.toLowerCase();
  const alternative = useMemo(() => {
    if (!preview || index < 0 || !moves[index]) return null;
    try {
      const chess = new Chess(index === 0 ? initialFen : moves[index-1].fen);
      const best = moves[index].best;
      const move = chess.move({from:best.slice(0,2),to:best.slice(2,4),promotion:best[4] || 'q'});
      return {fen:chess.fen(),san:move.san,from:move.from,to:move.to};
    } catch { return null; }
  },[preview,index,initialFen,moves]);
  const board = useMemo(() => {
    const squares = new Chess(alternative?.fen || (index < 0 ? initialFen : moves[index]?.fen || initialFen)).board();
    return flipped ? squares.slice().reverse().map(row => row.slice().reverse()) : squares;
  },[index,initialFen,moves,flipped,alternative]);
  const fullMoves = Math.ceil(moves.length / 2);
  const openReview = (game: Game, player = username.trim()) => {
    setSelected(game); setViewer(player); setOpen(true); setStarted(false); void analyze(game,player);
  };
  const ratingText = (value: number|null) => value === null ? '—' : value + ' Elo';
  const dateText = (date: number) => date ? new Date(date).toLocaleDateString(pl ? 'pl-PL' : 'en-US') : '—';

  return <section className="chess-panel">
    <header className="chess-head">
      <div><div className="section-kicker">CHESS.COM</div><h2>{pl ? 'Partie i analiza' : 'Games and review'}</h2>
      <p>{pl ? 'Wczytaj partie z Chess.com i sprawdź każdy ruch.' : 'Load Chess.com games and review every move.'}</p></div>
    </header>
    <form className="chess-search" onSubmit={loadGames}>
      <label>{pl ? 'Nick Chess.com' : 'Chess.com username'}<input value={username} onChange={e => setUsername(e.target.value)} placeholder="hikaru" maxLength={30}/></label>
      <button className="primary-btn" disabled={busy}>{busy ? (pl?'Pobieram…':'Loading…') : (pl?'Wczytaj partie':'Load games')}</button>
    </form>
    {error && !open && <p className="chess-error" role="alert">{error}</p>}
    <section className="chess-games">
      <div className="review-list-header"><h3>{historyOpen ? (pl?'Analizowane partie':'Analyzed games') : (pl?'Ostatnie partie':'Recent games')}</h3>
        <button className="outline-btn" onClick={()=>setHistoryOpen(v=>!v)}>{historyOpen ? (pl?'Ostatnie partie':'Recent games') : (pl?'Analizowane partie':'Analyzed games')}</button></div>
      {historyOpen && !saved.length && <p className="chess-muted">{pl?'Nie masz jeszcze zapisanych analiz.':'No saved reviews yet.'}</p>}
      {historyOpen && saved.map(entry=><div className="review-game-row" key={entry.id}>
        <div><strong>{entry.game.white.name}</strong> <i>vs</i> <strong>{entry.game.black.name}</strong><small>{dateText(entry.game.date)}</small></div>
        <button className="outline-btn" onClick={()=>openReview(entry.game,entry.viewer)}><BarChart3 size={16}/>{pl?'Otwórz analizę':'Open review'}</button>
      </div>)}
      {!historyOpen && !games.length && <p className="chess-muted">{pl ? 'Wpisz nick, aby znaleźć partie.' : 'Enter a username to find games.'}</p>}
      {!historyOpen && games.map((game,i) => <div className="review-game-row" key={game.date+'-'+i}>
        <div><strong>{game.white.name}</strong> <span>{game.white.rating || '—'}</span> <i>vs</i> <strong>{game.black.name}</strong> <span>{game.black.rating || '—'}</span>
          <small>{dateText(game.date)} · {game.timeControl}</small></div>
        <b>{game.result === '1-0' ? '1–0' : game.result === '0-1' ? '0–1' : '½–½'}</b>
        <button className="outline-btn" onClick={() => openReview(game)}><BarChart3 size={16}/>{pl?'Analiza':'Review'}</button>
      </div>)}
    </section>
    {open && selected && createPortal(<div className="review-overlay" role="dialog" aria-modal="true" aria-label={pl?'Przegląd partii':'Game review'}>
      <div className="review-shell">
        <button className="outline-btn review-close review-floating-close" onClick={close} aria-label={pl?'Zamknij':'Close'}><X size={20}/></button>
        {!started ? <main className="review-overview">
          <div className="review-paper">
            {moves.length ? <EvaluationGraph moves={moves}/> : <div className="review-graph review-graph-empty" aria-hidden="true"/>}
            <div className="review-table">
              <div className="review-table-head"><span>{pl?'Gracze':'Players'}</span>
                {[selected.white,selected.black].map((player,i) => <div key={i} className="review-player"><b className={i?'black-avatar':'white-avatar'}>{player.name.slice(0,2).toUpperCase()}</b><strong>{player.name}</strong><small>{player.rating || '—'}</small></div>)}
              </div>
              <div className="review-table-row"><span>{pl?'Dokładność':'Accuracy'}</span><b>{whiteAccuracy === null?'—':whiteAccuracy+'%'}</b><b>{blackAccuracy === null?'—':blackAccuracy+'%'}</b></div>
              {qualities.map(q => <div className="review-table-row" key={q}>
                <span className="review-category"><QualityIcon quality={q}/>{names[q][pl?0:1]}</span>
                <b>{moves.filter(m => m.color==='w' && m.quality===q).length}</b>
                <b>{moves.filter(m => m.color==='b' && m.quality===q).length}</b>
              </div>)}
              <div className="review-table-row review-result"><span>{pl?'Ruchy graczy':'Moves played'}</span><b>{moves.filter(m=>m.color==='w').length}</b><b>{moves.filter(m=>m.color==='b').length}</b></div>
              <div className="review-table-row"><span>{pl?'Szacowany ranking':'Estimated rating'}</span>
                <b>{ratingText(qualityPerformance(moves,'w',selected.white.rating,selected.black.rating))}</b>
                <b>{ratingText(qualityPerformance(moves,'b',selected.white.rating,selected.black.rating))}</b></div>
            </div>
          </div>
          <div className="review-overview-action">
            <div className="review-progress" role="status"><span>{analyzing ? (phase === 'loading' ? (pl?'Uruchamianie silnika':'Starting engine') : (pl?'Analiza ruchów':'Analyzing moves')) : moves.length ? (pl?'Analiza gotowa':'Analysis ready') : (pl?'Analiza oczekuje':'Analysis pending')} · {progress}%</span><progress max={100} value={progress}/></div>
            {cacheWarning && <p className="chess-error">{pl?'Nie udało się zapisać analizy na tym urządzeniu.':'Could not save this review on this device.'}</p>}
            {error && <div className="chess-error" role="alert">{error} <button className="outline-btn" onClick={() => void analyze(selected,viewer)}><RotateCcw size={15}/>{pl?'Ponów':'Retry'}</button></div>}
            <button className="primary-btn" disabled={analyzing || !moves.length} onClick={() => {setStarted(true);setIndex(-1);}}>{pl?'Rozpocznij analizę':'Start review'}</button>
            <small>{pl?'Ranking uwzględnia dokładność, rankingi obu graczy i bonus za ruchy genialne.':'The estimate uses accuracy, both player ratings and a bonus for brilliant moves.'}</small>
          </div>
        </main> : <main className="review-playback">
          <div className="review-board-wrap">
            <div className="chess-board review-board" aria-label={pl?'Szachownica':'Chessboard'}>
              {board.flatMap((row,r) => row.map((piece,c) => {
                const square = flipped ? 'hgfedcba'[c] + (r+1) : 'abcdefgh'[c] + (8-r);
                const last = alternative || (index >= 0 ? moves[index] : null);
                return <div key={square} title={square} className={'chess-square '+((r+c)%2?'dark':'light')+(last&&(last.from===square||last.to===square)?' last':'')}>
                  {piece && <img className="chess-piece-image" src={'/chess-pieces/'+piece.color+piece.type.toUpperCase()+'.png'} alt="" draggable={false}/>}
                  {!alternative && index >= 0 && last?.to===square && <span className="review-board-badge"><QualityIcon quality={moves[index].quality}/></span>}
                </div>;
              }))}
            </div>
            <div className="review-navigation">
              <button className="outline-btn" disabled={index<0} onClick={()=>{setPreview(false);setIndex(i=>Math.max(-1,i-1));}} aria-label={pl?'Poprzedni ruch':'Previous move'}><ArrowLeft size={20}/></button>
              <strong>{alternative ? (pl?'Najlepszy ruch · ':'Best move · ')+alternative.san : index<0?(pl?'Pozycja startowa':'Starting position'):Math.floor(index/2)+1+(index%2?'… ':'. ')+moves[index]?.san}</strong>
              <button className="outline-btn" disabled={preview || index>=moves.length-1} onClick={()=>setIndex(i=>Math.min(moves.length-1,i+1))} aria-label={pl?'Następny ruch':'Next move'}><ArrowRight size={20}/></button>
            </div>
          </div>
          <aside className="review-sidebar">
            <h3>{pl?'Ruchy partii':'Game moves'}</h3>
            <div className="review-current">{index>=0 ? <><QualityIcon quality={moves[index].quality}/><div><strong>{alternative ? (pl?"Najlepszy ruch":"Best move") : names[moves[index].quality][pl?0:1]}</strong><small>{alternative?.san || moves[index].san}</small></div></> : <span>{pl?'Przejdź do pierwszego ruchu.':'Go to the first move.'}</span>}</div>
            {index >= 0 && <button className="outline-btn review-best" disabled={preview || !moves[index].best || moves[index].best===moves[index].uci} onClick={()=>setPreview(true)}>{preview ? (pl?'Najlepszy ruch pokazany':'Showing best move') : moves[index].best===moves[index].uci ? (pl?'Zagrano najlepszy ruch':'Best move played') : (pl?'Pokaż najlepszy':'Show best move')}</button>}
            <div className="review-move-list" ref={moveListRef}>{Array.from({length:fullMoves},(_,n) => <div className="review-move-row" key={n}>
              <span>{n+1}.</span>{[n*2,n*2+1].map(i => moves[i] ? <button className={index===i?'active':''} key={i} disabled={preview} onClick={()=>setIndex(i)}><QualityIcon quality={moves[i].quality}/>{moves[i].san}</button> : <span key={i}>—</span>)}
            </div>)}</div>
          </aside>
        </main>}
      </div>
    </div>,document.body)}
  </section>;
}
