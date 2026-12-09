// In-browser shogi engine: YaneuraOu (NNUE K-P with the built-in
// SuishoPetite evaluation), the same engine lishogi uses for standard shogi.
// It runs locally as WebAssembly with threads, which needs a cross-origin
// isolated page (see vite.config.ts and coi-serviceworker in index.html).
import type { Side } from './board';

export interface PvLine {
  multipv: number;
  depth: number;
  /** Centipawns from the side to move's point of view. */
  cp?: number;
  /** Moves to mate: positive if the side to move mates. */
  mate?: number;
  pv: string[];
}

export interface Analysis {
  depth: number;
  lines: PvLine[];
}

export type EngineStatus = 'idle' | 'loading' | 'ready' | 'error' | 'unsupported';

interface EngineModule {
  addMessageListener(cb: (line: string) => void): void;
  postMessage(cmd: string): void;
}

declare global {
  interface Window {
    YaneuraOu_K_P?: (opts: { locateFile(path: string): string }) => Promise<EngineModule>;
  }
}

const MATE_CP = 100000;

/** A single number for comparing scores, from the side to move's point of view. */
export function scoreValue(l: Pick<PvLine, 'cp' | 'mate'>): number {
  if (l.mate !== undefined) return l.mate > 0 ? MATE_CP - l.mate : -MATE_CP - l.mate;
  return l.cp ?? 0;
}

/** Formats a score from Sente's point of view, e.g. "+120" or "Mate in 5 for Gote". */
export function formatScore(l: Pick<PvLine, 'cp' | 'mate'>, turn: Side): string {
  const flip = turn === 'sente' ? 1 : -1;
  if (l.mate !== undefined) {
    const forSente = l.mate * flip > 0;
    return `Mate in ${Math.abs(l.mate)} for ${forSente ? 'Sente' : 'Gote'}`;
  }
  const v = (l.cp ?? 0) * flip;
  return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}`;
}

export type Verdict = 'good' | 'inaccuracy' | 'mistake' | 'blunder';

/** Classifies a move by how many centipawns it loses compared with the engine's best move. */
export function verdict(loss: number): Verdict {
  if (loss >= 600) return 'blunder';
  if (loss >= 250) return 'mistake';
  if (loss >= 100) return 'inaccuracy';
  return 'good';
}

class Engine {
  status: EngineStatus = 'idle';
  error = '';
  private mod: EngineModule | undefined;
  private booting: Promise<void> | undefined;
  private waiters: { prefix: string; resolve: (line: string) => void }[] = [];
  private onInfo: ((line: string) => void) | undefined;
  private queue: Promise<unknown> = Promise.resolve();
  private searching = false;
  private generation = 0;
  private statusListeners = new Set<() => void>();

  supported(): boolean {
    return typeof SharedArrayBuffer !== 'undefined' && window.crossOriginIsolated === true && typeof WebAssembly === 'object';
  }

  onStatus(cb: () => void): () => void {
    this.statusListeners.add(cb);
    return () => this.statusListeners.delete(cb);
  }

  private setStatus(s: EngineStatus, error = '') {
    this.status = s;
    this.error = error;
    this.statusListeners.forEach(cb => cb());
  }

  private send(cmd: string) {
    this.mod!.postMessage(cmd);
  }

  private wait(prefix: string): Promise<string> {
    return new Promise(resolve => this.waiters.push({ prefix, resolve }));
  }

  private received(line: string) {
    if (line.startsWith('info') && this.onInfo) this.onInfo(line);
    const i = this.waiters.findIndex(w => line.startsWith(w.prefix));
    if (i >= 0) this.waiters.splice(i, 1)[0].resolve(line);
  }

  /** Loads the engine once. Safe to call repeatedly. */
  start(): Promise<void> {
    if (this.booting) return this.booting;
    if (!this.supported()) {
      this.setStatus('unsupported', 'This browser cannot run the engine here. Try reloading the page, or use a recent Chrome, Edge or Firefox.');
      return Promise.reject(new Error(this.error));
    }
    this.setStatus('loading');
    this.booting = (async () => {
      const base = new URL('engine/', document.baseURI).href;
      await new Promise<void>((resolve, reject) => {
        const s = document.createElement('script');
        s.src = `${base}yaneuraou.k-p.js`;
        s.onload = () => resolve();
        s.onerror = () => reject(new Error('Could not download the engine.'));
        document.head.appendChild(s);
      });
      this.mod = await window.YaneuraOu_K_P!({ locateFile: (path: string) => base + path });
      this.mod.addMessageListener(line => this.received(line));
      const usiok = this.wait('usiok');
      this.send('usi');
      await usiok;
      const threads = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
      this.send(`setoption name Threads value ${threads}`);
      this.send('setoption name USI_Hash value 64');
      this.send('setoption name PvInterval value 0');
      this.send('setoption name ConsiderationMode value true');
      this.send('setoption name BookFile value no_book');
      const ready = this.wait('readyok');
      this.send('isready');
      await ready;
      this.setStatus('ready');
    })().catch(err => {
      this.setStatus('error', err instanceof Error ? err.message : 'The engine failed to start.');
      this.booting = undefined;
      throw err;
    });
    return this.booting;
  }

  /**
   * Analyzes the position after `moves` from the start position (or from `sfen` when given).
   * A new call cancels the previous one, whose promise then resolves with what it found so far.
   */
  analyze(moves: string[], opts: { movetime: number; multipv?: number; sfen?: string; onUpdate?: (a: Analysis) => void }): Promise<Analysis> {
    const gen = ++this.generation;
    if (this.searching) this.send('stop');
    const run = async (): Promise<Analysis> => {
      await this.start();
      const result: Analysis = { depth: 0, lines: [] };
      if (gen !== this.generation) return result;
      const multipv = opts.multipv ?? 1;
      this.send(`setoption name MultiPV value ${multipv}`);
      const start = opts.sfen ? `sfen ${opts.sfen}` : 'startpos';
      this.send(`position ${start}${moves.length ? ` moves ${moves.join(' ')}` : ''}`);
      this.onInfo = line => {
        const l = parseInfo(line);
        if (!l) return;
        result.lines[l.multipv - 1] = l;
        result.depth = Math.max(result.depth, l.depth);
        if (gen === this.generation) opts.onUpdate?.({ depth: result.depth, lines: result.lines.filter(Boolean) });
      };
      const done = this.wait('bestmove');
      this.searching = true;
      this.send(`go movetime ${opts.movetime}`);
      await done;
      this.searching = false;
      this.onInfo = undefined;
      return { depth: result.depth, lines: result.lines.filter(Boolean) };
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }

  /** Cancels any running search. */
  stop(): void {
    this.generation++;
    if (this.searching) this.send('stop');
  }

  isCurrent(gen: number): boolean {
    return gen === this.generation;
  }
}

function parseInfo(line: string): PvLine | undefined {
  const t = line.split(' ');
  const at = (k: string) => t.indexOf(k);
  const pvAt = at('pv');
  const scoreAt = at('score');
  if (pvAt < 0 || scoreAt < 0) return undefined;
  const kind = t[scoreAt + 1];
  const val = Number(t[scoreAt + 2]);
  if (!Number.isFinite(val)) return undefined;
  const mpAt = at('multipv');
  return {
    multipv: mpAt >= 0 ? Number(t[mpAt + 1]) : 1,
    depth: Number(t[at('depth') + 1]) || 0,
    cp: kind === 'cp' ? val : undefined,
    mate: kind === 'mate' ? val : undefined,
    pv: t.slice(pvAt + 1).filter(Boolean),
  };
}

export const engine = new Engine();
