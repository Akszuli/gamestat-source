// Generate a bundled review from a historical PGN using the local Stockfish.
// Usage: node tools/build-chess-example.cjs input.pgn output.json
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'), {
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,resolveJsonModule:true,esModuleInterop:true}
}).outputText,filename);
const {Chess} = require('chess.js');
const {spawn} = require('node:child_process');
const readline = require('node:readline');
const {MultiPvCollector,isSacrifice,isMaterialWinningSacrifice} = require('../src/lib/chess-engine.ts');
const {classifyMove,moveAccuracy,winChance,winDiff} = require('../src/lib/chess-review.ts');
const {markBookMoves} = require('../src/lib/chess-openings.ts');
const book = require('../public/chess-opening-positions.json');
const input = fs.readFileSync(process.argv[2],'utf8').replace(/^\uFEFF/,'');
const chess = new Chess(); chess.loadPgn(input);
const history = chess.history({verbose:true}), headers=chess.getHeaders();
const engine = spawn(process.execPath,['public/stockfish/stockfish-19-single.js']);
const lines = readline.createInterface({input:engine.stdout});
let pending, collector;
lines.on('line',line=>{
  if (!pending) return;
  if (line.startsWith(pending.marker)) { const p=pending; pending=null; p.resolve(line); }
  else collector?.add(line);
});
engine.on('exit',code=>{ if(pending) pending.reject(new Error('Engine exited '+code)); });
function command(command,marker) {
  return new Promise((resolve,reject)=>{pending={marker,resolve,reject};engine.stdin.write(command+'\n');});
}
async function main() {
  await command('uci','uciok');
  await command('setoption name MultiPV value 2\nisready','readyok');
  const positions=[history[0].before,...history.map(m=>m.after)], evaluations=[];
  for (const fen of positions) {
    collector=new MultiPvCollector();
    const line=await command('position fen '+fen+'\ngo depth 18 nodes 500000','bestmove');
    evaluations.push(collector.result(line.split(/\s+/)[1],fen));
  }
  const moves=history.map((m,ply)=>{
    const a=evaluations[ply], b=evaluations[ply+1], after=-b.score;
    const uci=m.from+m.to+(m.promotion||'');
    const materialGain=isMaterialWinningSacrifice(m.before,m.after,m.color,m.to,evaluations[ply+1].best);
    const sacrifice=materialGain || isSacrifice(m.before,m.after,b.best,m.color,m.to);
    return {san:m.san,uci,best:a.best,color:m.color,from:m.from,to:m.to,fen:m.after,
      quality:classifyMove(a.score,after,uci,a.best,a.second,sacrifice,materialGain),beforeCp:a.score,afterCp:after,
      secondCp:a.second,winDiff:uci===a.best?0:winDiff(a.score,after),critical:a.second!==null&&a.score-a.second>150,
      accuracy:moveAccuracy(a.score,uci===a.best?a.score:after),whiteChance:winChance(m.color==='w'?after:-after),ply};
  });
  const initialFen=history[0].before;
  const reviewed=markBookMoves(moves,initialFen,book);
  const output={game:{id:'world-championship-1985-game-16',pgn:input,date:Date.UTC(1985,9,15),timeControl:'World Championship',
    white:{name:'Anatoly Karpov',rating:0},black:{name:'Garry Kasparov',rating:0},result:headers.Result},initialFen,moves:reviewed};
  fs.writeFileSync(process.argv[3],JSON.stringify(output)+'\n');
  process.stdout.write(JSON.stringify(reviewed.filter(m=>m.quality==='brilliant').map(m=>({ply:m.ply,san:m.san})))+'\n');
}
main().catch(error=>{process.stderr.write(error.message+'\n');process.exitCode=1;}).finally(()=>{engine.stdin.end('quit\n');});
