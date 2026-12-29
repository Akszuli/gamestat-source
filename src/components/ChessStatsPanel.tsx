'use client';

import { Chess, type Color, type Square } from 'chess.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, BarChart3, X, RotateCcw, SlidersHorizontal, Crown } from 'lucide-react';
import type { AccountRole } from './RoleBadge';
import type { Language } from '../lib/i18n';
import { classifyMove, moveAccuracy, qualities, qualityPerformance, sideAccuracy, winChance, winDiff, type Quality, type ReviewMove } from '../lib/chess-review';
import { isMaterialWinningSacrifice, isSacrifice } from '../lib/chess-engine';
import { analyzePositions } from '../lib/chess-worker';
import { getReview, saveReview, savedReviews, type ChessGame as Game, type SavedReview } from '../lib/chess-review-cache';
import { loadOpeningBook, markBookMoves } from '../lib/chess-openings';
import { REVIEW_VERSION } from '../lib/chess-review-cache';
import { chessOpponent, emptyChessFilters, matchesChessFilters, periodStart, type ChessFilters, type ChessPeriod } from '../lib/chess-filters';
import { evaluationLabel, whiteEvaluation, whiteShare } from '../lib/chess-evaluation';
import { explainMove } from '../lib/chess-commentary';
import { playMoveCue } from '../lib/chess-sound';
import exampleData from '../data/chess-example.json';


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
      // Read headers for the list; validate and replay moves only when opening a review.
      const h: Record<string,string> = {};
      for (const match of pgn.matchAll(/^\[(\w+)\s+"((?:\\.|[^"\\])*)"\]\s*$/gm)) h[match[1]] = match[2].replace(/\\(["\\])/g,'$1');
      if (h.Variant && h.Variant !== 'Standard' && h.Variant !== 'Chess') return [];
      const date = Date.parse((h.UTCDate || h.Date || '').replaceAll('.','-') + 'T' + (h.UTCTime || '00:00:00') + 'Z');
      return [{
        id: h.Link || pgn, pgn, date: Number.isFinite(date) ? date : 0,
        timeControl: h.TimeControl || '—',
        white: { name: h.White || 'White', rating: Number(h.WhiteElo) || 0, title: h.WhiteTitle || undefined },
        black: { name: h.Black || 'Black', rating: Number(h.BlackElo) || 0, title: h.BlackTitle || undefined },
        result: h.Result || '*'
      }];
    } catch { return []; }
  });
}

function parseClock(value: string): string {
  const parts=value.split(':');
  const seconds=Math.floor(Number(parts.pop()?.split('.')[0] || 0));
  const minutes=Number(parts.pop() || 0);
  const hours=Number(parts.pop() || 0);
  const pad=(n:number)=>String(n).padStart(2,'0');
  return hours ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}

function moveClocks(pgn: string): string[] {
  const result:string[]=[];
  const regex=/(\d+)\.(\.\.)?\s*([^\s{}]+)\s*\{\[%clk\s+([\d:.]+)\]\}/g;
  for (const match of pgn.matchAll(regex)) result[(Number(match[1])-1)*2+(match[2]?1:0)]=parseClock(match[4]);
  return result;
}

type ChessProfile={ avatar?: string; title?: string };
type PieceMotion={id:number;from:string;to:string;color:Color;piece:string;active:boolean};
const profileRequests=new Map<string,Promise<ChessProfile|null>>();
function fetchChessProfile(name:string):Promise<ChessProfile|null> {
  const username=name.trim().toLowerCase();
  if (!/^[a-z0-9_-]{2,30}$/.test(username)) return Promise.resolve(null);
  const cached=profileRequests.get(username);
  if (cached) return cached;
  const request=fetch('https://api.chess.com/pub/player/'+encodeURIComponent(username))
    .then(async response=>{
      if (!response.ok) return null;
      const profile=await response.json() as {avatar?:string;title?:string};
      return {avatar:profile.avatar,title:profile.title};
    }).catch(()=>null);
  profileRequests.set(username,request);
  return request;
}

function PlayerPortrait({name,avatar,title,className=''}:{name:string;avatar?:string;title?:string;className?:string}) {
  return <div className={'review-portrait '+className}>
    {avatar ? <img className="review-portrait-image" src={avatar} alt={name} loading="lazy" referrerPolicy="no-referrer"/> : <span className="review-portrait-image" aria-hidden="true">{name.trim().split(/[\s_]+/).slice(0,2).map(part=>part[0]||'').join('').toUpperCase()}</span>}
    {title && <b className="review-player-title">{title}</b>}
  </div>;
}

function QualityIcon({ quality }: { quality: Quality }) {
  return <img className="review-quality-icon" src={'/chess-qualities/' + quality + (quality === 'great' ? '.svg' : '.png')} alt="" draggable={false}/>;
}

function EvaluationBar({ score, flipped, pl }: { score: number | null; flipped: boolean; pl: boolean }) {
  const label = evaluationLabel(score);
  const advantage = score === null ? (pl?'Brak oceny':'No evaluation') : score > 0.5 ? (pl?'Przewaga białych':'White advantage') : score < -0.5 ? (pl?'Przewaga czarnych':'Black advantage') : (pl?'Równa pozycja':'Equal position');
  const share = whiteShare(score);
  return <div className={'review-eval-bar'+(flipped?' flipped':'')} tabIndex={0} role="img" aria-label={advantage+' '+label}>
    <div className="review-eval-white" style={{height:share+'%'}}/>
    <span className={'review-eval-value '+(score !== null && score > 0 ? 'on-white':'on-dark')}>{label}</span>
    <span className="review-eval-tooltip" role="tooltip">{advantage} <b>{label}</b></span>
  </div>;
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

export default function ChessStatsPanel({ language, role, exampleOnly = false }: { language: Language; role: AccountRole; exampleOnly?: boolean }) {
  const pl = language === 'pl';
  const premiumFilters = role !== 'player';
  const [username,setUsername] = useState('');
  const [loadedUsername,setLoadedUsername] = useState('');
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
  const [pieceMotion,setPieceMotion] = useState<PieceMotion|null>(null);
  const [viewer,setViewer] = useState('');
  const [historyOpen,setHistoryOpen] = useState(false);
  const [draft,setDraft] = useState<ChessFilters>({...emptyChessFilters});
  const [filters,setFilters] = useState<ChessFilters>({...emptyChessFilters});
  const [archives,setArchives] = useState<string[]>([]);
  const [archiveIndex,setArchiveIndex] = useState(0);
  const [filterError,setFilterError] = useState('');
  const [filterOpen,setFilterOpen] = useState(false);
  const archiveCache = useRef(new Map<string,Game[]>());
  const [saved,setSaved] = useState<SavedReview[]>([]);
  const [cacheWarning,setCacheWarning] = useState(false);
  const [profiles,setProfiles] = useState<Record<string,ChessProfile>>({});
  useEffect(() => { void savedReviews().then(setSaved); }, []);
  const abortRef = useRef<AbortController|null>(null);
  const runRef = useRef(0);
  const motionIdRef = useRef(0);
  const moveListRef = useRef<HTMLDivElement|null>(null);
  function selectMove(nextIndex:number) {
    if (Math.abs(nextIndex-index)===1) {
      const forward=nextIndex>index;
      const move=forward?moves[nextIndex]:moves[index];
      const from=forward?move?.from:move?.to;
      const to=forward?move?.to:move?.from;
      const targetFen=nextIndex<0?initialFen:moves[nextIndex]?.fen||initialFen;
      const targetPosition=new Chess(targetFen);
      const piece=to?targetPosition.get(to as Square):undefined;
      if (move&&from&&to&&piece) setPieceMotion({id:++motionIdRef.current,from,to,color:piece.color,piece:piece.type,active:false});
      else setPieceMotion(null);
    } else setPieceMotion(null);
    setIndex(nextIndex);
    if (nextIndex < 0 || !moves[nextIndex]) return;
    const move=moves[nextIndex];
    const kind=move.mate || move.san.includes('#') ? 'mate' : move.quality==='brilliant' || move.quality==='great' ? move.quality : move.check || move.san.includes('+') ? 'check' : move.castle || /^O-O/.test(move.san) ? 'castle' : move.captured || move.san.includes('x') ? 'capture' : move.quality==='blunder' ? 'blunder' : 'move';
    playMoveCue(kind);
  }
  useEffect(()=>{
    if (!pieceMotion) return;
    const id=pieceMotion.id;
    const frame=requestAnimationFrame(()=>setPieceMotion(current=>current?.id===id?{...current,active:true}:current));
    const timer=window.setTimeout(()=>setPieceMotion(current=>current?.id===id?null:current),540);
    return ()=>{cancelAnimationFrame(frame);window.clearTimeout(timer);};
  },[pieceMotion?.id]);
  useEffect(() => {
    if (!open || !selected || exampleOnly) return;
    let active=true;
    void Promise.all([selected.white,selected.black].map(async player=>[player.name,await fetchChessProfile(player.name)] as const))
      .then(rows=>{ if(active) setProfiles(previous=>({...previous,...Object.fromEntries(rows.filter((row):row is readonly [string,ChessProfile]=>!!row[1]).map(([name,profile])=>[name.toLowerCase(),profile]))})); });
    return ()=>{active=false;};
  },[open,exampleOnly,selected?.id,selected?.white.name,selected?.black.name]);
  useEffect(() => {
    const list = moveListRef.current;
    const active = list?.querySelector<HTMLElement>(".active");
    if (list && active) list.scrollTop += active.getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientHeight / 2 + active.clientHeight / 2;
  }, [index,started]);

  const close = () => {
    runRef.current++;
    abortRef.current?.abort(); abortRef.current = null;
    setAnalyzing(false); setOpen(false); setStarted(false); setError('');
  };
  useEffect(() => () => { runRef.current++; abortRef.current?.abort(); }, []);
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        runRef.current++; abortRef.current?.abort(); abortRef.current = null;
        setAnalyzing(false); setOpen(false); setStarted(false); setPreview(false); setError('');
      }
      if (started && preview && event.key === 'ArrowLeft') { setPreview(false); selectMove(Math.max(-1,index-1)); return; }
      if (started && !preview && event.key === 'ArrowRight') selectMove(Math.min(moves.length-1,index+1));
      if (started && !preview && event.key === 'ArrowLeft') selectMove(Math.max(-1,index-1));
    };
    window.addEventListener('keydown',onKey);
    return () => { document.body.style.overflow = previous; window.removeEventListener('keydown',onKey); };
  },[open,started,preview,moves.length,index]);

  async function readArchive(url: string): Promise<Game[]> {
    const cached = archiveCache.current.get(url);
    if (cached) return cached;
    const response = await fetch(url + '/pgn');
    if (!response.ok) throw new Error('archive');
    const rows = parseGames(await response.text());
    archiveCache.current.set(url,rows);
    return rows;
  }

  async function loadGames(event: React.FormEvent) {
    event.preventDefault();
    const clean = username.trim().toLowerCase();
    if (!/^[a-z0-9_-]{2,30}$/.test(clean)) {
      setError(pl ? 'Wpisz poprawny nick Chess.com.' : 'Enter a valid Chess.com username.'); return;
    }
    setBusy(true); setError(''); setSelected(null); setGames([]); setHistoryOpen(false);
    setFilters({...emptyChessFilters}); setDraft({...emptyChessFilters}); setFilterError(''); setArchives([]); setArchiveIndex(0);
    archiveCache.current.clear();
    try {
      const response = await fetch('https://api.chess.com/pub/player/' + encodeURIComponent(clean) + '/games/archives');
      if (!response.ok) throw new Error('archive');
      const archive = await response.json() as { archives: string[] };
      const urls = (archive.archives || []).slice().reverse();
      setArchives(urls);
      const found: Game[] = urls.length ? await readArchive(urls[0]) : [];
      setArchiveIndex(urls.length ? 1 : 0);
      found.sort((a,b) => b.date-a.date);
      setGames(found);
      setLoadedUsername(clean);
      if (!found.length) setError(pl ? 'Brak dostępnych partii standardowych.' : 'No standard games found.');
    } catch { setError(pl ? 'Nie udało się pobrać partii. Sprawdź nick i spróbuj ponownie.' : 'Could not load games. Check the username and try again.'); }
    finally { setBusy(false); }
  }

  async function applyFilters(event: React.FormEvent) {
    event.preventDefault();
    const next = {...draft, opponent:draft.opponent.trim(), ...(premiumFilters ? {} : {min:'',max:'',brilliant:false})};
    if ([next.min,next.max].some(v=>v!=='' && (!Number.isFinite(Number(v)) || Number(v)<0 || Number(v)>100)) ||
      (next.min!=='' && next.max!=='' && Number(next.min)>Number(next.max))) {
      setFilterError(pl?'Podaj zakres dokładności od 0 do 100%.':'Enter a valid accuracy range from 0 to 100%.'); return;
    }
    setFilterError('');
    if (historyOpen || !archives.length) { setFilters(next); setFilterOpen(false); return; }
    if (await refreshGames(next)) setFilterOpen(false);
  }

  async function refreshGames(next: ChessFilters) {
    if (next.min !== '' || next.max !== '' || next.brilliant) {
      setGames(saved.filter(row=>row.viewer.toLowerCase()===loadedUsername).map(row=>row.game));
      setArchiveIndex(archives.length); setFilters(next); return true;
    }
    setBusy(true); setError('');
    try {
      const start = periodStart(next.period);
      const relevant = archives.filter(url => {
        const match = url.match(/\/(\d{4})\/(\d{2})\/?$/);
        return !start || !match || new Date(Number(match[1]),Number(match[2]),1).getTime() > start;
      });
      const scanAll = next.period !== 'all' || !!next.opponent || !!next.min || !!next.max || next.brilliant;
      const urls = scanAll ? relevant : relevant.slice(0,1);
      const found: Game[] = [];
      for (const url of urls) found.push(...await readArchive(url));
      setGames(found.sort((a,b)=>b.date-a.date)); setArchiveIndex(scanAll ? archives.length : urls.length);
      setFilters(next);
      return true;
    } catch { setError(pl?'Nie udało się pobrać wszystkich partii. Spróbuj ponownie.':'Could not load all games. Please try again.'); return false; }
    finally { setBusy(false); }
  }

  function toggleHistory() {
    if (historyOpen && archives.length) void refreshGames(filters);
    setHistoryOpen(!historyOpen);
  }

  async function loadMore() {
    if (!archives[archiveIndex] || busy) return;
    setBusy(true); setError('');
    try {
      const rows = await readArchive(archives[archiveIndex]);
      setGames(previous=>[...previous,...rows].sort((a,b)=>b.date-a.date)); setArchiveIndex(i=>i+1);
    } catch { setError(pl?'Nie udało się wczytać kolejnych partii.':'Could not load more games.'); }
    finally { setBusy(false); }
  }

  async function analyze(game: Game, player: string) {
    const run = ++runRef.current;
    setAnalyzing(true); setPhase('loading'); setProgress(0); setMoves([]); setError(''); setIndex(-1); setPreview(false); setCacheWarning(false);
    const controller = new AbortController();
    abortRef.current?.abort(); abortRef.current = controller;
    try {
      const clocks=moveClocks(game.pgn);
      const gameChess = new Chess();
      gameChess.loadPgn(game.pgn);
      const history = gameChess.history({ verbose: true });
      const cached = await getReview(game.id);
      if (run !== runRef.current) return;
      const bookPromise = loadOpeningBook();
      if (cached && cached.version === REVIEW_VERSION) {
        const book = await bookPromise;
        if (run !== runRef.current) return;
        const cachedMoves=cached.moves.map((move,ply)=>({...move,clock:clocks[ply] ?? move.clock,captured:history[ply]?.captured,check:move.san.includes('+'),mate:move.san.includes('#'),quality:move.san.includes('#')?'best' as Quality:move.quality,castle:/^O-O/.test(move.san)}));
        const reviewedCached=markBookMoves(cachedMoves,cached.initialFen,book).map(move=>move.mate||move.san.includes('#')?{...move,quality:'best' as Quality}:move);
        setInitialFen(cached.initialFen); setMoves(reviewedCached); setProgress(100);
        if (reviewedCached.some((move,ply)=>move.clock!==cached.moves[ply]?.clock || move.captured!==cached.moves[ply]?.captured || move.quality!==cached.moves[ply]?.quality)) {
          const persisted=await saveReview({id:cached.id,game:cached.game,viewer:cached.viewer,moves:reviewedCached,initialFen:cached.initialFen});
          if(run===runRef.current) { setCacheWarning(!persisted); setSaved(await savedReviews()); }
        }
        return;
      }
      const firstFen = history[0]?.before || new Chess().fen();
      setInitialFen(firstFen);
      if (!history.length) throw new Error('empty');
      setProgress(1);
      const report = (stage: 'loading'|'analyzing', done: number, total: number) => {
        if (run !== runRef.current) return;
        setPhase(stage);
        setProgress(previous => Math.max(previous, stage === 'loading'
          ? Math.round(done / total * 5)
          : Math.min(90, 5 + Math.floor(done / total * 85))));
      };
      const positions = [firstFen,...history.map(move=>move.after)];
      const evaluations = await analyzePositions(positions,controller.signal,report);
      if (run !== runRef.current) return;
      const candidates: number[] = [];
      const scored: ReviewMove[] = history.map((move,ply) => {
        const before = evaluations[ply], after = evaluations[ply+1];
        const beforePlayer = before.score, afterPlayer = -after.score;
        const afterWhite = move.color === 'w' ? afterPlayer : -afterPlayer;
        const uci = move.from + move.to + (move.promotion || '');
        const diff = uci === before.best ? 0 : winDiff(beforePlayer,afterPlayer);
        const materialGain=isMaterialWinningSacrifice(move.before,move.after,move.color,move.to,after.best);
        const offered = materialGain || (diff <= 2 && isSacrifice(move.before,move.after,after.best,move.color,move.to));
        const onlyMove = uci === before.best && before.second !== null && before.score-before.second >= 180 &&
          before.score >= -150 && before.score <= 450;
        if (offered || onlyMove) candidates.push(ply);
        return {
          san:move.san, uci, best:before.best, color:move.color, from:move.from, to:move.to, fen:move.after,
          quality:move.san.includes('#')?'best':classifyMove(beforePlayer,afterPlayer,uci,before.best,null,false),
          beforeCp:beforePlayer, afterCp:afterPlayer, secondCp:before.second,
          winDiff:diff, critical:before.second !== null && beforePlayer-before.second > 150, ply,
          accuracy:moveAccuracy(beforePlayer,uci === before.best ? beforePlayer : afterPlayer),
          whiteChance:winChance(afterWhite), clock:clocks[ply], captured:move.captured,
          check:move.san.includes('+'), mate:move.san.includes('#'), castle:/^O-O/.test(move.san)
        };
      });
      // Confirm exceptional moves at greater depth before awarding great or brilliant.
      if (candidates.length) {
        const verifyPositions = candidates.flatMap(i=>[history[i].before,history[i].after]);
        try {
          const verified = await analyzePositions(verifyPositions,controller.signal,(_stage,done,total) => {
            if (run === runRef.current && _stage === 'analyzing') setProgress(90+Math.floor(done/total*9));
          },true);
          candidates.forEach((ply,n) => {
            const before=verified[n*2], after=verified[n*2+1], move=history[ply], scoredMove=scored[ply];
            const materialGain=isMaterialWinningSacrifice(move.before,move.after,move.color,move.to,after.best);
            const sacrifice=materialGain || isSacrifice(move.before,move.after,after.best,move.color,move.to);
            scoredMove.quality=move.san.includes('#')?'best':classifyMove(before.score,-after.score,scoredMove.uci,before.best,before.second,sacrifice,materialGain);
          });
        } catch (error) {
          // A failed optional verification must not discard the completed review.
          if (controller.signal.aborted) throw error;
        }
      }
      setProgress(100);
      if (run === runRef.current) {
        const book = await bookPromise;
        if (run !== runRef.current) return;
        const reviewed = markBookMoves(scored,firstFen,book).map(move=>move.mate||move.san.includes('#')?{...move,quality:'best' as Quality}:move);
        setMoves(reviewed);
        const persisted = await saveReview({id:game.id,game,viewer:player,moves:reviewed,initialFen:firstFen});
        if (run === runRef.current) { setCacheWarning(!persisted); setSaved(await savedReviews()); }
      }
    } catch {
      if (run === runRef.current) setError(pl ? 'Nie udało się ukończyć analizy. Spróbuj ponownie.' : 'Analysis could not be completed. Please try again.');
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      if (run === runRef.current) setAnalyzing(false);
    }
  }

  const whiteAccuracy = useMemo(() => sideAccuracy(moves,'w'),[moves]);
  const blackAccuracy = useMemo(() => sideAccuracy(moves,'b'),[moves]);
  const normalizedViewer=viewer.trim().toLowerCase();
  // Keep the searched/saved player at the bottom, and flip the evaluation bar with the board.
  const flipped=!!selected && !!normalizedViewer && selected.black.name.trim().toLowerCase()===normalizedViewer;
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
  const motionCoordinates = useMemo(()=>{
    if (!pieceMotion) return null;
    const cell=(square:string)=>{
      const file=square.charCodeAt(0)-97,rank=Number(square[1]);
      return flipped?{row:rank-1,col:7-file}:{row:8-rank,col:file};
    };
    return {from:cell(pieceMotion.from),to:cell(pieceMotion.to)};
  },[pieceMotion,flipped]);
  const fullMoves = Math.ceil(moves.length / 2);
  const evaluation = index < 0 ? whiteEvaluation(moves[0],true) : whiteEvaluation(moves[index],!!alternative);
  const commentary = useMemo(() => index >= 0 && moves[index] && !preview && role !== 'player'
    ? explainMove(moves[index],index ? moves[index-1].fen : initialFen,pl) : [],[index,moves,initialFen,pl,preview,role]);
  const playerProfile=(player:Game['white'])=>({avatar:player.avatar || profiles[player.name.toLowerCase()]?.avatar,title:player.title || profiles[player.name.toLowerCase()]?.title});
  const playerOutcomeClass=(color:Color)=>selected?.result==='1-0'?(color==='w'?'review-player-winner':'review-player-loser'):selected?.result==='0-1'?(color==='b'?'review-player-winner':'review-player-loser'):'';
  const clockAt=(color:Color)=>index<0?undefined:[...moves.slice(0,index+1)].reverse().find(move=>move.color===color)?.clock;
  const capturedBy=(color:Color)=>index<0?[]:moves.slice(0,index+1).filter(move=>move.color===color&&move.captured).map(move=>move.captured!);
  const materialPoints:Record<string,number>={p:1,n:3,b:3,r:5,q:9};
  const currentMaterial=board.flat().reduce((balance,piece)=>piece ? balance+(piece.color==='w'?1:-1)*(materialPoints[piece.type]||0) : balance,0);
  const materialFor=(color:Color)=>color==='w'?currentMaterial:-currentMaterial;
  const openExample = () => {
    runRef.current++; abortRef.current?.abort();
    setSelected(exampleData.game as Game); setViewer(exampleData.game.black.name);
    setProfiles({});
    const gameChess=new Chess(); gameChess.loadPgn(exampleData.game.pgn); const history=gameChess.history({verbose:true});
    const sampleMoves=(exampleData.moves as ReviewMove[]).map((move,ply)=>({...move,captured:history[ply]?.captured,check:move.san.includes('+'),mate:move.san.includes('#'),quality:move.san.includes('#')?'best' as Quality:move.quality,castle:/^O-O/.test(move.san)}));
    setInitialFen(exampleData.initialFen); setMoves(sampleMoves);
    setProgress(100); setAnalyzing(false); setError(''); setCacheWarning(false);
    setIndex(-1); setPreview(false); setStarted(false); setOpen(true);
  };
  const openReview = (game: Game, player = loadedUsername) => {
    setProfiles({}); setSelected(game); setViewer(player); setOpen(true); setStarted(false); void analyze(game,player);
  };
  const ratingText = (value: number|null) => value === null ? '—' : value + ' Elo';
  const dateText = (date: number) => date ? new Date(date).toLocaleDateString(pl ? 'pl-PL' : 'en-US') : '—';
  const savedById = useMemo(() => new Map(saved.map(row=>[row.id,row])),[saved]);
  const visibleGames = games.filter(game => {
    const row = savedById.get(game.id);
    return matchesChessFilters(game,loadedUsername,filters,row?.viewer.toLowerCase()===loadedUsername ? row : undefined);
  });
  const visibleSaved = saved.filter(row=>matchesChessFilters(row.game,row.viewer,filters,row));
  const hasAdvanced = !!(filters.min || filters.max || filters.brilliant);

  return <section className="chess-panel" data-example-only={exampleOnly ? 'true' : undefined}>
    {!exampleOnly && <header className="chess-head">
      <div><div className="section-kicker">CHESS.COM</div><h2>{pl ? 'Partie i analiza' : 'Games and review'}</h2>
      <p>{exampleOnly ? (pl?'Zobacz, jak ocena silnika i oznaczenia ruchów odsłaniają przebieg partii mistrzowskiej.':'Explore how engine evaluations and move labels reveal the story of a championship game.') : (pl ? 'Wczytaj partie z Chess.com i sprawdź każdy ruch.' : 'Load Chess.com games and review every move.')}</p></div>
    </header>}
    <article className="chess-example-card">
      <div className="chess-example-info"><small>{pl?'Mistrzostwa świata · Moskwa 1985':'World Championship · Moscow 1985'}</small><strong>Anatoly Karpov – Garry Kasparov</strong>
        <div className="chess-example-players">
          <div className="chess-example-player"><PlayerPortrait name={exampleData.game.white.name} avatar={exampleData.game.white.avatar} title={exampleData.game.white.title}/><span><b>{exampleData.game.white.name}</b><small>{exampleData.game.white.rating} Elo · {pl?'białe':'White'}</small></span></div>
          <span className="chess-example-versus">vs</span>
          <div className="chess-example-player"><PlayerPortrait name={exampleData.game.black.name} avatar={exampleData.game.black.avatar} title={exampleData.game.black.title}/><span><b>{exampleData.game.black.name}</b><small>{exampleData.game.black.rating} Elo · {pl?'czarne':'Black'}</small></span></div>
        </div>
        <span>{pl?'Partia 16 · gotowy przegląd ruch po ruchu · wynik 0–1':'Game 16 · move-by-move review · result 0–1'}</span>
        {exampleOnly && <small className="chess-photo-credit">{pl?'Portrety: ':'Portraits: '}<a href="https://commons.wikimedia.org/wiki/File:Ohra_schaaktoernooi_Karpov,_Bestanddeelnr_933-3781.jpg" target="_blank" rel="noreferrer">Karpov · CC0</a>{' · '}<a href="https://commons.wikimedia.org/wiki/File:Garry_Kasparov_(Luzern_1982).jpg" target="_blank" rel="noreferrer">Kasparov · Klaus Krtschil · CC BY-SA 4.0</a></small>}</div>
      <button className="outline-btn" type="button" onClick={openExample}><BarChart3 size={16}/>{pl?'Przykładowa analiza':'Example review'}</button>
    </article>
    {!exampleOnly && <>
    <form className="chess-search" onSubmit={loadGames}>
      <label>{pl ? 'Nick Chess.com' : 'Chess.com username'}<input value={username} onChange={e => setUsername(e.target.value)} placeholder="hikaru" maxLength={30}/></label>
      <button className="primary-btn" disabled={busy}>{busy ? (pl?'Pobieram…':'Loading…') : (pl?'Wczytaj partie':'Load games')}</button>
    </form>
    {error && !open && <p className="chess-error" role="alert">{error}</p>}
    <section className="chess-games">
      <div className="review-list-header"><h3>{historyOpen ? (pl?'Przenalizowane partie':'Analyzed games') : (pl?'Ostatnie partie':'Recent games')}</h3>
        <div className="chess-list-actions"><button className="outline-btn" aria-expanded={filterOpen} onClick={()=>setFilterOpen(v=>!v)}><SlidersHorizontal size={16}/>{pl?'Filtry':'Filters'}</button>
        <button className="outline-btn" disabled={busy} onClick={toggleHistory}>{historyOpen ? (pl?'Ostatnie partie':'Recent games') : (pl?'Przenalizowane partie':'Analyzed games')}</button></div></div>
      {filterOpen && <form className="chess-filters" onSubmit={applyFilters}>
        <div className="chess-filter-fields">
          <label>{pl?'Okres':'Period'}<select value={draft.period} onChange={e=>setDraft({...draft,period:e.target.value as ChessPeriod})}>
            {([['today','Dzisiaj','Today'],['week','Ten tydzień','This week'],['month','Ten miesiąc','This month'],['all','Ogółem','All time']] as const).map(([v,p,en])=><option key={v} value={v}>{pl?p:en}</option>)}
          </select></label>
          <label>{pl?'Nick przeciwnika':'Opponent username'}<input value={draft.opponent} maxLength={30} onChange={e=>setDraft({...draft,opponent:e.target.value})} placeholder={pl?'Dowolny':'Any'}/></label>
        </div>
        <div className="chess-premium-filters"><div className="chess-filter-caption"><Crown size={15}/><strong>Premium</strong></div>
          <div className="chess-filter-fields">
            <label>{pl?'Dokładność od (%)':'Accuracy from (%)'}<input type="number" min="0" max="100" step="0.1" disabled={!premiumFilters} value={draft.min} onChange={e=>setDraft({...draft,min:e.target.value})} placeholder="0"/></label>
            <label>{pl?'Dokładność do (%)':'Accuracy to (%)'}<input type="number" min="0" max="100" step="0.1" disabled={!premiumFilters} value={draft.max} onChange={e=>setDraft({...draft,max:e.target.value})} placeholder="100"/></label>
            <label className="chess-brilliant-filter" title={pl?'Tylko partie z ruchem genialnym':'Only games with a brilliant move'}>
              <span><QualityIcon quality="brilliant"/><span className="sr-only">{pl?'Ruch genialny':'Brilliant move'}</span></span>
              <input type="checkbox" disabled={!premiumFilters} checked={draft.brilliant} onChange={e=>setDraft({...draft,brilliant:e.target.checked})}/>
            </label>
          </div>
          <small>{!premiumFilters ? (pl?'Dostępne dla Premium i ról administracyjnych.':'Available with Premium or a staff role.') : (pl?'Filtry dokładności i genialności obejmują zapisane analizy wybranego gracza.':'Accuracy and brilliant filters use the selected player’s saved reviews.')}</small>
        </div>
        {filterError && <p className="chess-error" role="alert">{filterError}</p>}
        <div className="chess-list-actions"><button type="button" className="outline-btn" disabled={busy} onClick={()=>setDraft({...emptyChessFilters})}>{pl?'Wyczyść pola':'Clear fields'}</button>
          <button className="primary-btn" disabled={busy}>{busy?(pl?'Wczytywanie…':'Loading…'):(pl?'Zastosuj filtry':'Apply filters')}</button></div>
      </form>}
      {hasAdvanced && <p className="chess-muted">{pl?'Wyniki obejmują partie z zapisaną analizą.':'Results include games with saved reviews.'}</p>}
      {historyOpen && !visibleSaved.length && <p className="chess-muted">{pl?'Brak przenalizowanych partii pasujących do filtrów.':'No analyzed games match the filters.'}</p>}
      {historyOpen && visibleSaved.map(entry=><div className="review-game-row" key={entry.id}>
        <div><strong>{entry.game.white.name}</strong> <i>vs</i> <strong>{entry.game.black.name}</strong><small>{dateText(entry.game.date)}</small></div>
        <button className="outline-btn" onClick={()=>openReview(entry.game,entry.viewer)}><BarChart3 size={16}/>{pl?'Otwórz analizę':'Open review'}</button>
      </div>)}
      {!historyOpen && !games.length && <p className="chess-muted">{pl ? 'Wpisz nick, aby znaleźć partie.' : 'Enter a username to find games.'}</p>}
      {!historyOpen && !!games.length && !visibleGames.length && <p className="chess-muted">{pl?'Brak partii pasujących do filtrów.':'No games match the filters.'}</p>}
      {!historyOpen && visibleGames.map((game,i) => <div className="review-game-row" key={game.date+'-'+i}>
        <div><strong>{game.white.name}</strong> <span>{game.white.rating || '—'}</span> <i>vs</i> <strong>{game.black.name}</strong> <span>{game.black.rating || '—'}</span>
          <small>{dateText(game.date)} · {game.timeControl}</small></div>
        <b>{game.result === '1-0' ? '1–0' : game.result === '0-1' ? '0–1' : '½–½'}</b>
        <button className="outline-btn" onClick={() => openReview(game)}><BarChart3 size={16}/>{pl?'Analiza':'Review'}</button>
      </div>)}
      {!historyOpen && archiveIndex < archives.length && <button className="outline-btn chess-load-more" disabled={busy} onClick={()=>void loadMore()}>{busy?(pl?'Wczytywanie…':'Loading…'):(pl?'Wczytaj więcej':'Load more')}</button>}
    </section>
    </>}
    {open && selected && createPortal(<div className="review-overlay" role="dialog" aria-modal="true" aria-label={pl?'Przegląd partii':'Game review'}>
      <div className="review-shell">
        <button className="outline-btn review-close review-floating-close" onClick={close} aria-label={pl?'Zamknij':'Close'}><X size={20}/></button>
        {!started ? <main className="review-overview">
          <div className="review-paper">
            {moves.length ? <EvaluationGraph moves={moves}/> : <div className="review-graph review-graph-empty" aria-hidden="true"/>}
            <div className="review-table">
              <div className="review-table-head"><span>{pl?'Gracze':'Players'}</span>
                {[selected.white,selected.black].map((player,i) => { const color=i?'b':'w';const profile=playerProfile(player); return <div key={i} className={'review-player '+playerOutcomeClass(color)}><PlayerPortrait name={player.name} avatar={profile.avatar} title={profile.title} className={i?'black-avatar':'white-avatar'}/><strong>{player.name}</strong><small>{player.rating || '—'}{player.rating ? ' Elo' : ''}</small></div>; })}
              </div>
              <div className="review-table-row"><span>{pl?'Dokładność':'Accuracy'}</span><b>{whiteAccuracy === null?'—':whiteAccuracy+'%'}</b><b>{blackAccuracy === null?'—':blackAccuracy+'%'}</b></div>
              <div className="review-table-row"><span>{pl?'Szacowany ranking':'Estimated rating'}</span>
                <b>{ratingText(qualityPerformance(moves,'w',selected.white.rating,selected.black.rating,selected.result))}</b>
                <b>{ratingText(qualityPerformance(moves,'b',selected.white.rating,selected.black.rating,selected.result))}</b></div>
              {qualities.map(q => <div className="review-table-row" key={q}>
                <span className="review-category"><QualityIcon quality={q}/>{names[q][pl?0:1]}</span>
                <b>{moves.length ? moves.filter(m => m.color==='w' && m.quality===q).length : '—'}</b>
                <b>{moves.length ? moves.filter(m => m.color==='b' && m.quality===q).length : '—'}</b>
              </div>)}
              <div className="review-table-row review-result"><span>{pl?'Ruchy graczy':'Moves played'}</span><b>{moves.filter(m=>m.color==='w').length}</b><b>{moves.filter(m=>m.color==='b').length}</b></div>

            </div>
          </div>
          <div className="review-overview-action">
            <div className="review-progress" role="status"><span>{analyzing ? (phase === 'loading' ? (pl?'Uruchamianie silnika':'Starting engine') : (pl?'Analiza ruchów':'Analyzing moves')) : moves.length ? (pl?'Analiza gotowa':'Analysis ready') : (pl?'Analiza oczekuje':'Analysis pending')}</span><strong>{progress}%</strong><progress max={100} value={progress}/></div>
            {cacheWarning && <p className="chess-error">{pl?'Nie udało się zapisać analizy na tym urządzeniu.':'Could not save this review on this device.'}</p>}
            {error && <div className="chess-error" role="alert">{error} <button className="outline-btn" onClick={() => void analyze(selected,viewer)}><RotateCcw size={15}/>{pl?'Ponów':'Retry'}</button></div>}
            <button className="primary-btn" disabled={analyzing || !moves.length} onClick={() => {setStarted(true);setIndex(-1);}}>{pl?'Rozpocznij analizę':'Start review'}</button>
            <small>{pl?'Ranking uwzględnia dokładność, rankingi, wynik, bonus za ruchy genialne i karę za poważne błędy.':'The estimate uses accuracy, both ratings, the result, brilliant-move bonuses and blunder penalties.'}</small>
          </div>
        </main> : <main className="review-playback">
          <div className="review-board-column">
          <div className="review-board-wrap">
            <div className="review-player-rail">
              <div className="review-live-players">{([['w',selected.white],['b',selected.black]] as const).map(([color,player])=>{const profile=playerProfile(player);const clock=clockAt(color);return <div className={'review-live-player '+(color==='w'?'white-live':'black-live')+' '+playerOutcomeClass(color)} key={color}>
                <PlayerPortrait name={player.name} avatar={profile.avatar} title={profile.title}/>
                <strong title={player.name}>{player.name}</strong><small>{player.rating ? `${player.rating} Elo` : '—'}</small>
                {clock && <time className="review-clock" aria-label={pl?'Pozostały czas':'Time remaining'}>{clock}</time>}
                <div className="review-material-row" title={pl?'Zdobyte bierki i bilans materiału':'Captured pieces and material balance'}>
                  <div className="review-captured-pieces">{Array.from(new Set(capturedBy(color))).map(piece=><span key={piece}><img src={'/chess-pieces/v1.0.47/'+(color==='w'?'b':'w')+piece.toUpperCase()+'.png'} alt=""/><small>×{capturedBy(color).filter(item=>item===piece).length}</small></span>)}</div>
                  <b className={materialFor(color)>0?'material-positive':''}>{materialFor(color)>0?`+${materialFor(color)}`:materialFor(color)}</b>
                </div>
              </div>;})}</div>
              <EvaluationBar score={evaluation} flipped={flipped} pl={pl}/>
            </div>
            <div className="review-board-stage">
              <div className="chess-board review-board" aria-label={pl?'Szachownica':'Chessboard'}>
              {board.flatMap((row,r) => row.map((piece,c) => {
                const square = flipped ? 'hgfedcba'[c] + (r+1) : 'abcdefgh'[c] + (8-r);
                const last = alternative || (index >= 0 ? moves[index] : null);
                const moveQuality:Quality=alternative?'best':index>=0?moves[index].quality:'good';
                const moveSquare=!!last&&(last.from===square||last.to===square);
                const motionSource=pieceMotion?.active&&pieceMotion.from===square;
                const motionTarget=pieceMotion?.to===square;
                return <div key={square} title={square} className={'chess-square '+((r+c)%2?'dark':'light')+(moveSquare?' last move-'+moveQuality:'')+(motionSource?' motion-source':'')+(motionTarget?' motion-target':'')}>
                  {piece && <img className="chess-piece-image" src={'/chess-pieces/v1.0.47/'+piece.color+piece.type.toUpperCase()+'.png'} alt="" draggable={false} loading="eager" decoding="sync" fetchPriority="high"/>}
                  {!alternative && index >= 0 && last?.to===square && <span className="review-board-badge"><QualityIcon quality={moves[index].quality}/></span>}
                </div>;
              }))}
              {pieceMotion&&motionCoordinates&&<img aria-hidden="true" className={'review-piece-motion'+(pieceMotion.active?' active':'')} src={'/chess-pieces/v1.0.47/'+pieceMotion.color+pieceMotion.piece.toUpperCase()+'.png'} alt="" draggable={false} style={{left:`${motionCoordinates.from.col*12.5}%`,top:`${motionCoordinates.from.row*12.5}%`,transform:pieceMotion.active?`translate3d(${(motionCoordinates.to.col-motionCoordinates.from.col)*100}%,${(motionCoordinates.to.row-motionCoordinates.from.row)*100}%,0)`:'translate3d(0,0,0)'}}/>}
              </div>
            </div>
            <div className="review-navigation">
              <button className="outline-btn" disabled={index<0} onClick={()=>{setPreview(false);selectMove(Math.max(-1,index-1));}} aria-label={pl?'Poprzedni ruch':'Previous move'}><ArrowLeft size={20}/></button>
              <strong>{alternative ? (pl?'Najlepszy ruch · ':'Best move · ')+alternative.san : index<0?(pl?'Pozycja startowa':'Starting position'):Math.floor(index/2)+1+(index%2?'… ':'. ')+moves[index]?.san}</strong>
              <button className="outline-btn" disabled={preview || index>=moves.length-1} onClick={()=>selectMove(Math.min(moves.length-1,index+1))} aria-label={pl?'Następny ruch':'Next move'}><ArrowRight size={20}/></button>
            </div>
          </div>
          </div>
          <aside className="review-sidebar">
            <h3>{pl?'Ruchy partii':'Game moves'}</h3>
            <div className="review-current">{index>=0 ? <><QualityIcon quality={moves[index].quality}/><div><strong>{alternative ? (pl?"Najlepszy ruch":"Best move") : names[moves[index].quality][pl?0:1]}</strong><small>{alternative?.san || moves[index].san}</small></div></> : <span>{pl?'Przejdź do pierwszego ruchu.':'Go to the first move.'}</span>}</div>
            {index >= 0 && moves[index].quality!=='book' && <button className="outline-btn review-best" disabled={preview || !moves[index].best || moves[index].best===moves[index].uci} onClick={()=>setPreview(true)}>{preview ? (pl?'Najlepszy ruch pokazany':'Showing best move') : moves[index].best===moves[index].uci ? (pl?'Zagrano najlepszy ruch':'Best move played') : (pl?'Pokaż najlepszy':'Show best move')}</button>}
            {!!commentary.length && <section className="review-commentary" aria-label={pl?'Komentarz Premium':'Premium commentary'}>
              <strong><Crown size={15}/>{pl?'Komentarz Premium':'Premium commentary'}</strong>
              {commentary.map((line,i)=><p key={i}>{line}</p>)}
            </section>}
            <div className="review-move-list" ref={moveListRef}>{Array.from({length:fullMoves},(_,n) => <div className="review-move-row" key={n}>
              <span>{n+1}.</span>{[n*2,n*2+1].map(i => moves[i] ? <button className={index===i?'active':''} key={i} disabled={preview} onClick={()=>selectMove(i)}><QualityIcon quality={moves[i].quality}/>{moves[i].san}</button> : <span key={i}>—</span>)}
            </div>)}</div>
          </aside>
        </main>}
      </div>
    </div>,document.body)}
  </section>;
}
