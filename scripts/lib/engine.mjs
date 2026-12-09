// Runs the YaneuraOu WebAssembly engine (the one the site uses) inside Node,
// for build scripts. analyse() returns the score and best line for a position.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export class NodeEngine {
  static async start() {
    const YaneuraOu = require('@mizarjp/yaneuraou.k-p/lib/yaneuraou.k-p.js');
    const e = new NodeEngine();
    e.mod = await YaneuraOu();
    e.listeners = [];
    e.mod.addMessageListener(line => { for (const l of [...e.listeners]) l(line); });
    await e.cmd('usi', l => l === 'usiok');
    e.mod.postMessage('setoption name USI_Hash value 64');
    await e.cmd('isready', l => l === 'readyok');
    return e;
  }

  cmd(text, done) {
    return new Promise(resolve => {
      const lines = [];
      const fn = l => {
        lines.push(l);
        if (done(l)) { this.listeners.splice(this.listeners.indexOf(fn), 1); resolve(lines); }
      };
      this.listeners.push(fn);
      this.mod.postMessage(text);
    });
  }

  /**
   * Searches the position after `moves` (USI, from the start) for `movetime` ms.
   * Returns the score from the side to move's point of view (mate as +-100000
   * minus the distance) and the principal variation.
   */
  async analyse(moves, movetime = 300) {
    this.mod.postMessage(`position startpos${moves.length ? ' moves ' + moves.join(' ') : ''}`);
    const lines = await this.cmd(`go movetime ${movetime}`, l => l.startsWith('bestmove'));
    let score = 0, pv = [];
    for (const l of lines) {
      const m = l.match(/score (cp|mate) (-?\d+)/);
      const p = l.match(/ pv (.+)$/);
      if (m && p) {
        const v = Number(m[2]);
        score = m[1] === 'cp' ? v : v > 0 ? 100000 - v : -100000 - v;
        pv = p[1].trim().split(' ');
      }
    }
    const best = lines.at(-1).split(' ')[1];
    if (!pv.length && best && best !== 'resign' && best !== 'win') pv = [best];
    return { score, pv, best };
  }

  quit() {
    this.mod.postMessage('quit');
    this.mod.terminate?.();
  }
}
