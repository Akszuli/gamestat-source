const fs = require('node:fs');
const { Chess } = require('chess.js');
const positions = new Map();
function addLine(pgn, name = '') {
  const chess = new Chess();
  try {
    const tokens = pgn.replace(/\d+\.(?:\.\.)?/g,' ').trim().split(/\s+/);
    for (let i=0;i<tokens.length && i<40;i++) {
      chess.move(tokens[i]);
      const key=chess.fen().split(' ').slice(0,4).join(' ');
      if (!positions.has(key)) positions.set(key,'');
      if (i===tokens.length-1) positions.set(key,name);
    }
  } catch (error) { console.warn('Skipped opening:', name || pgn, String(error)); }
}
for (const file of ['a','b','c','d','e']) {
  const lines = fs.readFileSync('data/chess-openings/'+file+'.tsv','utf8').trim().split(/\r?\n/).slice(1);
  for (const line of lines) {
    const [,name,pgn] = line.split('\t');
    if (pgn) addLine(pgn,name);
  }
}
for (const line of fs.readFileSync('data/chess-openings/common-lines.txt','utf8').split(/\r?\n/)) {
  if (line.trim() && !line.startsWith('#')) addLine(line.trim());
}
fs.writeFileSync('public/chess-opening-positions.json',JSON.stringify(Object.fromEntries(positions)));
console.log('Prepared '+positions.size+' opening positions.');
