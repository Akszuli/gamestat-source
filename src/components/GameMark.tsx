const marks = { cs:'CS', lol:'L', val:'V', cr:'CR', tft:'TFT', chess:'♟' } as const;
export default function GameMark({game}:{game:keyof typeof marks}) {
  return <span className="game-mark" aria-hidden="true">{marks[game]}</span>;
}
