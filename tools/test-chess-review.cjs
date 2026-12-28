const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => {
  const source = ts.transpileModule(fs.readFileSync(filename,'utf8'), {
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
  }).outputText;
  module._compile(source,filename);
};
const review = require('../src/lib/chess-review.ts');
const {MultiPvCollector,isSacrifice} = require('../src/lib/chess-engine.ts');
const {Chess} = require('chess.js');
assert.equal(review.normalizeScore({type:'mate',value:3}),9700);
assert.equal(review.normalizeScore({type:'mate',value:-3}),-9700);
assert.equal(review.normalizeScore({type:'cp',value:20000}),10000);
assert.equal(review.winChance(0),50);
assert.equal(review.moveAccuracy(0,0),99.9999);
assert.equal(review.classifyMove(100,100,'e2e4','e2e4',-80,true),'brilliant');
assert.equal(review.classifyMove(100,100,'e2e4','e2e4',-80,false),'great');
assert.equal(review.classifyMove(100,100,'e2e4','e2e4',50,false),'best');
assert.equal(review.classifyMove(451,451,'e2e4','e2e4',200,true),'best');
assert.equal(review.classifyMove(-151,-151,'e2e4','e2e4',-400,true),'best');
assert.equal(review.classifyMove(100,100,'d2d4','e2e4',-100,true),'excellent');
const sample = [
  {color:'w',quality:'book',accuracy:100,ply:0,winDiff:0},
  {color:'w',quality:'best',accuracy:100,ply:6,critical:true},
  {color:'w',quality:'mistake',accuracy:50,ply:8}
];
assert.equal(review.sideAccuracy(sample,'w'),80);
assert.equal(review.qualityPerformance(sample,'w',1000,1000),Math.round(1000+(80-(50+200*.02))*32));
for (const [caps,elo] of [[60,1120],[70,1440]]) {
  assert.equal(review.qualityPerformance([{color:'w',quality:'best',accuracy:caps,ply:6}],'w',800,800),elo);
}
const bonus = [{color:'w',quality:'brilliant',accuracy:100,ply:6}];
assert.equal(review.qualityPerformance(bonus,'w',3000,3000),3342);
const {markBookMoves} = require('../src/lib/chess-openings.ts');
const book = require('../public/chess-opening-positions.json');
const opening = new Chess();
const initial = opening.fen();
const openingMoves = ['e4','d6','Nf3','Nf6','Nc3','g6','Bb5+','Nc6'].map((san,ply)=>{
  const move=opening.move(san);
  return {san,color:move.color,from:move.from,to:move.to,fen:move.after,quality:'best',accuracy:100,whiteChance:50,uci:'',best:'',ply};
});
assert.ok(markBookMoves(openingMoves,initial,book).every(move=>move.quality==='book'));
const {spawn} = require('node:child_process');
const engine = spawn(process.execPath,['public/stockfish/stockfish-19-single.js']);
const collector = new MultiPvCollector();
let pending = '', started = false;
const timer = setTimeout(()=>{console.error('Engine timeout');engine.kill();process.exitCode=1;},30000);
engine.stdout.on('data',data=>{
  pending += data.toString();
  const lines = pending.split('\n'); pending = lines.pop();
  for (const raw of lines) {
    const line=raw.trim();
    if (line==='uciok' && !started) {
      started=true;
      engine.stdin.write('setoption name MultiPV value 2\nposition startpos\ngo depth 8\n');
    }
    collector.add(line);
    if (line.startsWith('bestmove ')) {
      try {
        const result=collector.result(line.split(/\s+/)[1],new Chess().fen());
        assert.equal(typeof result.score,'number');
        assert.equal(typeof result.second,'number');
        assert.ok(result.score>=result.second);
        console.log('Stockfish MultiPV and rating tests passed',result);
      } catch (e) { console.error(e);process.exitCode=1; }
      clearTimeout(timer);engine.kill();
    }
  }
});
engine.stderr.on('data',data=>process.stderr.write(data));
engine.stdin.write('uci\n');
