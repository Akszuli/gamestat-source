const fs = require('node:fs');
const { Chess } = require('chess.js');
const positions = new Map();
for (const file of ['a','b','c','d','e']) {
  const lines = fs.readFileSync('data/chess-openings/'+file+'.tsv','utf8').trim().split(/\r?\n/).slice(1);
  for (const line of lines) {
    const [,name,pgn] = line.split('\t');
    if (!pgn) continue;
    const chess = new Chess();
    try {
      const tokens = pgn.replace(/\d+\.(?:\.\.)?/g,' ').trim().split(/\s+/);
      for (let i=0;i<tokens.length && i<40;i++) {
        chess.move(tokens[i]);
        const key=chess.fen().split(' ').slice(0,4).join(' ');
        if (!positions.has(key)) positions.set(key,'');
        if (i===tokens.length-1) positions.set(key,name);
      }
    } catch { /* Skip malformed lines in the source dataset. */ }
  }
}
fs.writeFileSync('public/chess-opening-positions.json',JSON.stringify(Object.fromEntries(positions)));
console.log('Prepared '+positions.size+' opening positions.');
