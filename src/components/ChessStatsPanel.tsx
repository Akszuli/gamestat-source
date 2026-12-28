'use client';

import { Chess, type Move } from 'chess.js';
import { useMemo, useRef, useState, useEffect } from 'react';
import type { AccountRole } from './RoleBadge';
import type { Language } from '../lib/i18n';

type ArchivedGame = { url:string; pgn:string; time_control:string; end_time:number; white:{username:string;rating:number;result:string}; black:{username:string;rating:number;result:string}; rules?:string };
type ReviewMove = {san:string;uci:string;quality:'brilliant'|'best'|'excellent'|'good'|'inaccuracy'|'mistake'|'blunder';loss:number;fen:string};
const labels={pl:{title:'Partie i analiza',intro:'Wpisz publiczny nick Chess.com, aby wczytać partie i przejrzeć ruchy z lokalnym silnikiem Stockfish.',user:'Nick Chess.com',load:'Wczytaj partie',loading:'Pobieram archiwum…',games:'Ostatnie partie',review:'Analizuj partię',analyzing:'Analizuję ruchy lokalnie…',white:'Białe',black:'Czarne',result:'Wynik',accurate:'Dokładność',moves:'Ruchy',performance:'Szacowana siła tej partii',start:'Rozpocznij analizę',prev:'Poprzedni ruch',next:'Następny ruch',engine:'Stockfish działa lokalnie. Analiza nie wysyła partii do usługi AI.',empty:'Wybierz partię z listy.',quota:'Analizy partii są bez limitu. Analiza Premium będzie dodana później.',fail:'Nie udało się wczytać profilu lub partii. Sprawdź nick i spróbuj ponownie.',noGames:'Brak publicznych partii w najnowszym archiwum.'},en:{title:'Games and review',intro:'Enter a public Chess.com username to load games and review moves with the local Stockfish engine.',user:'Chess.com username',load:'Load games',loading:'Loading archive…',games:'Recent games',review:'Review game',analyzing:'Analyzing moves locally…',white:'White',black:'Black',result:'Result',accurate:'Accuracy',moves:'Moves',performance:'Estimated performance for this game',start:'Start analysis',prev:'Previous move',next:'Next move',engine:'Stockfish runs locally. Your games are not sent to an AI service.',empty:'Choose a game from the list.',quota:'Game reviews are unlimited. Premium analysis will be added later.',fail:'Could not load this profile or its games. Check the username and try again.',noGames:'No public games in the latest archive.'}} as const;
const glyph:Record<ReviewMove['quality'],string>={brilliant:'!!',best:'★',excellent:'✓',good:'👍',inaccuracy:'?!',mistake:'?',blunder:'×'};
const qualityName:Record<ReviewMove['quality'],string>={brilliant:'Genialny',best:'Najlepszy',excellent:'Bardzo dobry',good:'Dobry',inaccuracy:'Niedokładność',mistake:'Błąd',blunder:'Poważny błąd'};
function parsePgn(text:string):ArchivedGame[]{const chunks=text.split(/(?=\[Event\s)/g).filter(part=>/^\[Event\s/m.test(part));const games:ArchivedGame[]=[];for(const pgn of chunks){try{const chess=new Chess();chess.loadPgn(pgn);const h=chess.getHeaders();const white=h.White??'White',black=h.Black??'Black';games.push({url:h.Link??'',pgn,time_control:h.TimeControl??'—',end_time:Date.parse(`${(h.UTCDate??h.Date??'1970.01.01').replaceAll('.','-')}T${h.UTCTime??'00:00:00'}Z`)/1000,white:{username:white,rating:Number(h.WhiteElo)||0,result:h.Result==='1-0'?'win':h.Result==='0-1'?'checkmated':h.Result==='1/2-1/2'?' agreed':'loss'},black:{username:black,rating:Number(h.BlackElo)||0,result:h.Result==='0-1'?'win':h.Result==='1-0'?'checkmated':h.Result==='1/2-1/2'?' agreed':'loss'},rules:h.Variant});}catch{/* skip malformed archive entry */}}return games;}
function initialSquares(){const chess=new Chess();return chess.board();}

export default function ChessStatsPanel({language,role}:{language:Language;role:AccountRole}){
 const pl=language==='pl';const t=pl?labels.pl:labels.en;const [username,setUsername]=useState('');const [games,setGames]=useState<ArchivedGame[]>([]);const [selected,setSelected]=useState<ArchivedGame|null>(null);const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [moves,setMoves]=useState<ReviewMove[]>([]);const [moveAt,setMoveAt]=useState(-1);const [analyzing,setAnalyzing]=useState(false);const [analysisOpen,setAnalysisOpen]=useState(false);const [analysisStarted,setAnalysisStarted]=useState(false);const [board,setBoard]=useState(initialSquares());const [lastMove,setLastMove]=useState<string[]>([]);const chessPremium=role!=='player';const workerRef=useRef<Worker|null>(null);const runRef=useRef(0);const [progress,setProgress]=useState(0);useEffect(()=>()=>{runRef.current++;workerRef.current?.terminate();},[]);
 const current=moveAt>=0?moves[moveAt]:null;const position=useMemo(()=>{const chess=new Chess();if(selected)try{chess.loadPgn(selected.pgn);const history=chess.history({verbose:true});chess.reset();for(let i=0;i<=moveAt&&i<history.length;i++)chess.move(history[i]);}catch{}return chess;},[selected,moveAt]);
 async function loadGames(event?:React.FormEvent){event?.preventDefault();const clean=username.trim().toLowerCase();if(!/^[a-z0-9_-]{2,30}$/.test(clean)){setError(t.fail);return;}setBusy(true);setError('');try{const response=await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(clean)}/games/archives`,{headers:{Accept:'application/json'}});if(!response.ok)throw new Error('profile');const archive=await response.json() as {archives?:string[]};const urls=(archive.archives??[]).slice(-3).reverse();const found:ArchivedGame[]=[];for(const url of urls){const pgnResponse=await fetch(`${url}/pgn`,{headers:{Accept:'text/plain'}});if(pgnResponse.ok)found.push(...parsePgn(await pgnResponse.text()));if(found.length>=60)break;}found.sort((a,b)=>b.end_time-a.end_time);setGames(found.slice(0,60));setSelected(null);setMoves([]);if(!found.length)setError(t.noGames);}catch{setError(t.fail);}finally{setBusy(false);}}
 async function analyze(){
  if(!selected||analyzing)return;
  const run=++runRef.current;
  setAnalyzing(true);setError('');setProgress(0);setMoves([]);
  let worker:Worker|null=null;
  try{
   worker=new Worker('/stockfish/stockfish-19-lite-single.js');workerRef.current=worker;
   const engine=worker;
   await new Promise<void>((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error('engine')),30000);
    engine.onmessage=e=>{if(String(e.data).includes('uciok')){clearTimeout(timer);resolve();}};
    engine.onerror=()=>{clearTimeout(timer);reject(new Error('engine'));};
    engine.postMessage('uci');
   });
   const chess=new Chess();chess.loadPgn(selected.pgn);
   const history=chess.history({verbose:true});chess.reset();
   const evaluate=(fen:string)=>new Promise<number>((resolve,reject)=>{
    let score=0;
    const timer=setTimeout(()=>reject(new Error('timeout')),30000);
    engine.onmessage=e=>{
     const line=String(e.data);
     const cp=line.match(/\bscore cp (-?\d+)/);if(cp)score=Number(cp[1]);
     const mate=line.match(/\bscore mate (-?\d+)/);if(mate)score=Number(mate[1])>0?30000:-30000;
     if(line.startsWith('bestmove')){clearTimeout(timer);resolve(score);}
    };
    engine.onerror=()=>{clearTimeout(timer);reject(new Error('engine'));};
    engine.postMessage('position fen '+fen);engine.postMessage('go depth 10');
   });
   const scored:ReviewMove[]=[];
   let before=await evaluate(chess.fen());
   for(const move of history){
    if(run!==runRef.current)return;
    const played=chess.move(move);
    const after=await evaluate(chess.fen());
    const loss=Math.max(0,before+after);
    const quality:ReviewMove['quality']=loss<=10?'best':loss<=30?'excellent':loss<=70?'good':loss<=120?'inaccuracy':loss<=250?'mistake':'blunder';
    scored.push({san:played.san,uci:played.from+played.to+(played.promotion??''),quality,loss,fen:chess.fen()});
    before=after;setProgress(Math.round(scored.length/Math.max(1,history.length)*100));
   }
   if(run!==runRef.current)return;
   setMoves(scored);setMoveAt(-1);setLastMove([]);setBoard(new Chess().board());
  }catch{
   if(run===runRef.current)setError(pl?'Nie udało się ukończyć analizy. Spróbuj ponownie.':'Analysis could not be completed. Please try again.');
  }finally{
   worker?.terminate();if(workerRef.current===worker)workerRef.current=null;
   if(run===runRef.current)setAnalyzing(false);
  }
 }
 function closeAnalysis(){
  runRef.current++;workerRef.current?.terminate();workerRef.current=null;
  setAnalyzing(false);setAnalysisOpen(false);setAnalysisStarted(false);setError('');
 } function step(delta:number){const next=Math.max(-1,Math.min(moves.length-1,moveAt+delta));setMoveAt(next);const chess=new Chess();if(selected)try{chess.loadPgn(selected.pgn);const history=chess.history({verbose:true});chess.reset();for(let i=0;i<=next&&i<history.length;i++)chess.move(history[i]);if(next>=0){const move=history[next];setLastMove([move.from,move.to]);}else setLastMove([]);setBoard(chess.board());}catch{}}
 const accuracy=moves.length?Math.max(0,Math.min(100,Math.round(100-moves.reduce((sum,m)=>sum+m.loss,0)/(moves.length*12)))):0;const perf=Math.max(100,Math.min(2900,Math.round(700+accuracy*17+(moves.length>30?100:0))));
 return <section className={`chess-panel ${analysisOpen?(analysisStarted?'chess-analysis-fullscreen chess-review-started':'chess-analysis-fullscreen chess-review-preview'):''}`}><header className="chess-head"><div><div className="section-kicker">♟ CHESS.COM</div><h2>{t.title}</h2><p>{t.intro}</p></div><span className="chess-engine-badge">Stockfish 19 · lokalnie</span></header><form className="chess-search" onSubmit={loadGames}><label>{t.user}<input value={username} onChange={e=>setUsername(e.target.value)} placeholder="hikaru" autoComplete="off" maxLength={30}/></label><button className="primary-btn" disabled={busy}>{busy?t.loading:t.load}</button></form>{error&&<p role="alert" className="chess-error">{error}</p>}<div className="chess-layout"><section className="chess-games"><h3>{t.games}</h3>{games.map((game,index)=><button key={`${game.end_time}-${index}`} className={`chess-game-row ${selected===game?'selected':''}`} onClick={()=>{setSelected(game);setMoves([]);setMoveAt(-1);setBoard(initialSquares());}}><span><b>{game.white.username}</b> {game.white.rating||'—'} <i>vs</i> <b>{game.black.username}</b> {game.black.rating||'—'}</span><strong>{game.white.result==='win'?'1–0':game.black.result==='win'?'0–1':'½–½'}</strong><small>{new Date(game.end_time*1000).toLocaleDateString(pl?'pl-PL':'en-US')} · {game.time_control}</small></button>)}{!games.length&&!busy&&!error&&<p className="chess-muted">Wpisz nick, aby znaleźć partie.</p>}</section><section className="chess-review"><div className="chess-review-top"><h3>{t.review}</h3>{selected&&<>{analysisOpen&&<button className="outline-btn" type="button" aria-label="Close analysis" onClick={closeAnalysis}>×</button>}<button className="primary-btn" onClick={()=>{if(analysisOpen){setAnalysisStarted(true);void analyze()}else{setAnalysisStarted(false);setAnalysisOpen(true);void analyze()}}} disabled={analyzing||analysisOpen}>{analyzing?t.analyzing:(pl?'Analizuj partię':'Review game')}</button></>}</div>{selected?<><div className="chess-review-grid"><div className={`chess-board ${analysisOpen&&!analysisStarted ? "chess-board-wait" : ""}`} aria-label="Szachownica">{board.flatMap((row,r)=>row.map((piece,c)=>{const square=`${'abcdefgh'[c]}${8-r}`;const isLast=lastMove.includes(square);return <div key={square} className={`chess-square ${(r+c)%2?'dark':'light'} ${isLast?'last':''}`} title={square}>{piece&&<img className="chess-piece-image" src={"/chess-pieces/"+piece.color+piece.type.toUpperCase()+".png"} alt="" draggable={false}/> }</div>}))}</div><div className="chess-summary"><div><span>{t.accurate}</span><strong>{moves.length?`${accuracy}%`:'—'}</strong></div><div><span>{t.moves}</span><strong>{moves.length||(()=>{try{const c=new Chess();c.loadPgn(selected.pgn);return c.history().length}catch{return '—'}})()}</strong></div><div><span>{t.performance}</span><strong>{moves.length?perf:'—'} Elo</strong></div><p>{t.engine}</p>{current&&<div className={`chess-quality ${current.quality}`}><b>{glyph[current.quality]}</b><span>{qualityName[current.quality]} · {current.san}<small>Przewaga zmiany oceny: {current.loss} cp</small></span></div>}</div></div>{analysisOpen&&!analysisStarted&&<div className="chess-preview-action">{error&&<p role="alert" className="chess-error">{error} <button type="button" className="outline-btn" onClick={()=>void analyze()}>{pl?"Spróbuj ponownie":"Retry"}</button></p>}<button className="primary-btn" disabled={analyzing||!moves.length} onClick={()=>setAnalysisStarted(true)}>{analyzing?t.analyzing+" "+progress+"%":t.start}</button></div>}<div className="chess-move-controls"><button className="outline-btn" disabled={!moves.length||moveAt<0} onClick={()=>step(-1)} aria-label={t.prev}>←</button><span>{moveAt<0?'—':`${Math.floor(moveAt/2)+1}${moveAt%2?'. … ':'. '}${current?.san}`}</span><button className="outline-btn" disabled={!moves.length||moveAt>=moves.length-1} onClick={()=>step(1)} aria-label={t.next}>→</button></div>{moves.length>0&&<div className="chess-move-list">{moves.map((move,i)=><button key={`${i}-${move.uci}`} className={i===moveAt?'current':''} onClick={()=>{setMoveAt(i);const chess=new Chess();chess.loadPgn(selected.pgn);const history=chess.history({verbose:true});chess.reset();for(let j=0;j<=i;j++)chess.move(history[j]);setBoard(chess.board());setLastMove([history[i].from,history[i].to]);}}><small>{Math.floor(i/2)+1}{i%2?'…':'.'}</small>{move.san}<i className={`quality-dot ${move.quality}`}>{glyph[move.quality]}</i></button>)}</div>}</>:<div className="chess-empty">{t.empty}<small>{t.quota}</small></div>}</section></div></section>;
}
