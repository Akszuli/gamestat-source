import { MultiPvCollector, type EngineResult } from './chess-engine';

type Progress = (phase: 'loading'|'analyzing', completed: number, total: number) => void;

class StockfishWorker {
  private worker: Worker | null = null;
  private cancel: (() => void) | null = null;
  constructor(private signal: AbortSignal) {
    signal.addEventListener('abort',this.dispose,{once:true});
  }
  dispose = () => {
    this.cancel?.();
    this.cancel = null;
    this.worker?.terminate();
    this.worker = null;
  };
  private async start(onDownload?: (fraction: number) => void, timeout = 120000) {
    this.dispose();
    if (this.signal.aborted) throw new Error('cancelled');
    const worker = new Worker('/stockfish/stockfish-19-single.js');
    this.worker = worker;
    await new Promise<void>((resolve,reject) => {
      const channel = new MessageChannel();
      const finish = (error?: Error) => {
        clearTimeout(timer);
        channel.port1.close();
        this.cancel = null;
        if (error) reject(error); else resolve();
      };
      const timer = setTimeout(()=>finish(new Error('engine startup')),timeout);
      this.cancel = () => finish(new Error('cancelled'));
      channel.port1.onmessage = event => {
        const value = Number(event.data?.percent);
        if (Number.isFinite(value)) onDownload?.(Math.max(0,Math.min(1,value)));
      };
      worker.onmessage = event => { if (String(event.data).includes('uciok')) finish(); };
      worker.onerror = () => finish(new Error('engine startup'));
      worker.postMessage({progressPort:channel.port2},[channel.port2]);
      worker.postMessage('uci');
    });
    worker.postMessage('setoption name MultiPV value 2');
  }
  async ready(onDownload?: (fraction: number) => void, timeout?: number) {
    try { await this.start(onDownload,timeout); }
    catch (error) { this.dispose(); throw error; }
  }
  private search(fen: string, depth: number, ms: number): Promise<EngineResult> {
    const worker = this.worker;
    if (!worker || this.signal.aborted) return Promise.reject(new Error('cancelled'));
    return new Promise((resolve,reject) => {
      const collector = new MultiPvCollector();
      const finish = (error?: Error, best = '') => {
        clearTimeout(timer);
        this.cancel = null;
        if (error) { reject(error); return; }
        try { resolve(collector.result(best,fen)); } catch (e) { reject(e); }
      };
      const timer = setTimeout(()=>finish(new Error('engine timeout')),30000);
      this.cancel = () => finish(new Error('cancelled'));
      worker.onmessage = event => {
        const line = String(event.data);
        if (line.startsWith('bestmove')) finish(undefined,line.split(/\s+/)[1] || '');
        else collector.add(line);
      };
      worker.onerror = () => finish(new Error('engine error'));
      worker.postMessage('ucinewgame');
      worker.postMessage('position fen '+fen);
      worker.postMessage('go depth '+depth+' nodes '+(depth > 16 ? 1500000 : 400000)+' movetime '+ms);
    });
  }
  async evaluate(fen: string, deep: boolean) {
    try { return await this.search(fen,deep?20:16,deep?2200:700); }
    catch (error) {
      if (this.signal.aborted) throw error;
      await this.ready();
      return this.search(fen,deep?20:16,deep?2200:700);
    }
  }
}

export async function analyzePositions(fens: string[], signal: AbortSignal, onProgress: Progress, deep = false): Promise<EngineResult[]> {
  if (!fens.length) return [];
  const engines: StockfishWorker[] = [];
  try {
    onProgress('loading',0,1);
    const first = new StockfishWorker(signal);
    engines.push(first);
    await first.ready(fraction=>onProgress('loading',fraction,1));
    // A second worker shares the browser's cached engine download.
    if (fens.length >= 8 && (navigator.hardwareConcurrency || 2) >= 4) {
      const second = new StockfishWorker(signal);
      engines.push(second);
      try { await second.ready(undefined,25000); }
      catch (error) {
        second.dispose(); engines.pop();
        if (signal.aborted) throw error;
      }
    }
    const results: EngineResult[] = new Array(fens.length);
    let completed = 0;
    onProgress('analyzing',0,fens.length);
    await Promise.all(engines.map(async (engine,workerIndex) => {
      for (let index=workerIndex;index<fens.length;index+=engines.length) {
        if (signal.aborted) throw new Error('cancelled');
        results[index] = await engine.evaluate(fens[index],deep);
        onProgress('analyzing',++completed,fens.length);
      }
    }));
    return results;
  } finally { engines.forEach(engine=>engine.dispose()); }
}
