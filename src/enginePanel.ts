// Live engine analysis box shared by the builder and the explorer.
import type { App } from './app';
import { engine, formatScore, type Analysis } from './engine';
import { moveLabel, replay, type Pos } from './shogi';
import { esc } from './ui';

export interface EnginePanelOptions {
  app: App;
  /** Called when the user clicks a suggested line. */
  onPlay(usi: string): void;
  /** Called with the engine's best move so the view can draw an arrow. */
  onBest(usi: string | undefined): void;
  /** Called as the engine scores the moves here, for the move table's Eval column. */
  onAnalysis?(a: Analysis | undefined): void;
}

const MOVETIME = 2500;

export class EnginePanel {
  readonly el: HTMLElement;
  private moves: string[] = [];
  private pos: Pos | undefined;
  private analysis: Analysis | undefined;
  private offStatus: () => void;

  constructor(private opts: EnginePanelOptions) {
    this.el = document.createElement('div');
    this.el.className = 'section engine-box';
    this.el.addEventListener('click', e => {
      const t = e.target as HTMLElement;
      if (t.closest('[data-engine-toggle]')) {
        const s = this.opts.app.store.settings;
        s.engineOn = !s.engineOn;
        this.opts.app.persist();
        if (s.engineOn) this.run();
        else { this.opts.onBest(undefined); this.render(); }
        return;
      }
      const line = t.closest<HTMLElement>('[data-pv]');
      if (line) this.opts.onPlay(line.dataset.pv!);
    });
    this.offStatus = engine.onStatus(() => this.render());
  }

  private on(): boolean {
    return this.opts.app.store.settings.engineOn;
  }

  /** Scores for the move table are wanted even when the lines are hidden. */
  private wanted(): boolean {
    return this.on() || (this.opts.app.store.settings.evals && engine.supported());
  }

  setPosition(moves: string[], pos: Pos): void {
    this.moves = moves;
    this.pos = pos;
    this.analysis = undefined;
    this.opts.onBest(undefined);
    this.opts.onAnalysis?.(undefined);
    this.render();
    if (this.wanted()) this.run();
  }

  private run() {
    const moves = this.moves;
    if (this.pos?.isEnd()) return this.render();
    engine.analyze(moves, {
      movetime: MOVETIME,
      multipv: this.opts.app.store.settings.evals ? 8 : 3,
      onUpdate: a => {
        if (moves !== this.moves) return;
        this.analysis = a;
        if (this.on()) this.opts.onBest(a.lines[0]?.pv[0]);
        this.opts.onAnalysis?.(a);
        this.render();
      },
    }).catch(() => this.render());
    this.render();
  }

  private render() {
    const on = this.on();
    const notation = this.opts.app.store.settings.notation;
    let body = '';
    if (!on) {
      body = '<p class="muted small">Turn on to see the engine\'s best moves here. The engine runs on your device.</p>';
    } else if (engine.status === 'unsupported' || engine.status === 'error') {
      body = `<p class="small bad">${esc(engine.error)}</p>`;
    } else if (engine.status === 'loading') {
      body = '<p class="muted small">Loading the engine (about 1.5 MB, first time only)...</p>';
    } else if (this.pos?.isEnd()) {
      body = '<p class="muted small">The game is over in this position.</p>';
    } else if (!this.analysis?.lines.length) {
      body = '<p class="muted small">Thinking...</p>';
    } else if (this.pos) {
      body = this.analysis.lines.slice(0, 3).map(l => {
        const ps = replay(l.pv.slice(0, 6), this.pos!);
        const labels = l.pv.slice(0, ps.length - 1).map((u, i) => esc(moveLabel(ps[i], u, notation)));
        return `<div class="pv" data-pv="${l.pv[0]}" role="button" tabindex="0" title="Play ${labels[0] ?? ''}">
          <span class="score">${esc(formatScore(l, this.pos!.turn))}</span>
          <span class="line"><strong>${labels[0] ?? ''}</strong> ${labels.slice(1).join(' ')}</span>
        </div>`;
      }).join('');
    }
    const depth = on && this.analysis?.depth ? `<span class="muted small">depth ${this.analysis.depth}</span>` : '';
    this.el.innerHTML = `
      <h3>Engine ${depth}
        <button class="switch ${on ? 'on' : ''}" data-engine-toggle role="switch" aria-checked="${on}" title="Turn engine analysis on or off"><span></span></button>
      </h3>
      ${body}`;
  }

  destroy(): void {
    this.offStatus();
    engine.stop();
  }
}
