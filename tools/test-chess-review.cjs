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
const evaluation = require('../src/lib/chess-evaluation.ts');
assert.equal(evaluation.whiteEvaluation({color:'b',afterCp:125}),-125);
assert.equal(evaluation.whiteEvaluation({color:'w',beforeCp:80},true),80);
assert.equal(evaluation.whiteEvaluation(undefined),null);
assert.equal(evaluation.evaluationLabel(-125),'−1.25');
assert.equal(evaluation.evaluationLabel(0),'0.00');
assert.ok(evaluation.whiteShare(200)>50 && evaluation.whiteShare(-200)<50);
const filters = require('../src/lib/chess-filters.ts');
const filterGame = {date:new Date(2026,11,28,12).getTime(),white:{name:'Alice'},black:{name:'Bob'}};
const filterReview = {moves:[{color:'b',quality:'brilliant',accuracy:95,ply:6},{color:'w',quality:'best',accuracy:70,ply:7}]};
const filterNow = new Date(2026,11,28,15);
assert.equal(filters.chessOpponent(filterGame,'BOB'),'Alice');
assert.equal(filters.matchesChessFilters(filterGame,'Bob',{period:'today',opponent:'ali',min:'90',max:'100',brilliant:true},filterReview,filterNow),true);
assert.equal(filters.matchesChessFilters(filterGame,'Alice',{period:'week',opponent:'bob',min:'90',max:'',brilliant:true},filterReview,filterNow),false);
assert.equal(filters.matchesChessFilters(filterGame,'Bob',{period:'month',opponent:'',min:'',max:'80',brilliant:false},filterReview,filterNow),false);
assert.equal(filters.matchesChessFilters(filterGame,'Bob',{period:'all',opponent:'',min:'',max:'',brilliant:true},undefined,filterNow),false);
assert.equal(filters.matchesChessFilters(filterGame,'Bob',{period:'today',opponent:'',min:'',max:'',brilliant:false},undefined,new Date(2026,11,29)),false);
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
assert.equal(review.qualityPerformance(sample,'w',1000,1000,'1/2-1/2'),Math.round(1000+(80-(64+1000/125))*26));
const gameMoves = [{color:'w',quality:'best',accuracy:70.4,ply:6}];
assert.equal(review.qualityPerformance(gameMoves,'w',819,819,'1-0'),860);
assert.equal(review.qualityPerformance(gameMoves,'w',819,819,'0-1'),770);
assert.equal(review.qualityPerformance(gameMoves,'w',819,819,'1/2-1/2'),815);
assert.equal(review.qualityPerformance([{...gameMoves[0],quality:'brilliant'}],'w',819,819,'1-0'),1010);
const before = '4k3/8/8/8/8/2q5/1R6/7K w - - 0 1';
const sacrifice = new Chess(before);
sacrifice.move('Rb3');
assert.equal(isSacrifice(before,sacrifice.fen(),'c3b3','w','b3'),true);
assert.equal(isSacrifice(before,sacrifice.fen(),'c3d3','w','b3'),false);
const tradeFen = '4k3/8/8/8/8/2p5/1P6/2R4K w - - 0 1';
const trade = new Chess(tradeFen);
trade.move('Rxc3');
assert.equal(isSacrifice(tradeFen,trade.fen(),'','w','c3'),false);
// Capturing another piece or declining a capture is not a sacrifice of the moved piece.
assert.equal(isSacrifice(
  '1r1qr1k1/p4p1p/5bp1/4p3/2pNR3/1P3P1P/P4P2/R2Q2K1 w - - 0 19',
  '1r1qr1k1/p4p1p/2N2bp1/4p3/2p1R3/1P3P1P/P4P2/R2Q2K1 b - - 1 19',
  'd8d1','w','c6'),false);
assert.equal(isSacrifice(
  '4r1k1/p6p/1r3pp1/4b3/2p1R3/1P3P1P/P4P2/4R1K1 w - - 0 23',
  '4r1k1/p6p/1r3pp1/4b3/2p1RP2/1P5P/P4P2/4R1K1 b - - 0 23',
  'e5c3','w','f4'),false);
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
