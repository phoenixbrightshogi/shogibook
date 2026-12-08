// Builds opening statistics (move counts and results per position) from game
// move lists, in the same shape the app's explorer uses. Only moves and
// results are kept: no player names, dates or comments.
import { mkdir, writeFile } from 'node:fs/promises';
import { play, posKey, startPos } from '../../src/shogi.ts';

export class OpeningStats {
  /** @param {number} depth plies counted per game  @param {number} minGames prune moves seen fewer times */
  constructor(depth = 30, minGames = 3) {
    this.depth = depth;
    this.minGames = minGames;
    this.games = 0;
    /** @type {Map<string, Map<string, [number, number, number]>>} */
    this.tree = new Map();
    this.seen = new Set();
  }

  /** @param {string[]} moves USI  @param {'sente'|'gote'|'draw'|undefined} winner */
  add(moves, winner) {
    const key = moves.slice(0, this.depth).join(' ');
    if (moves.length < 4 || this.seen.has(moves.join(' '))) return false;
    this.seen.add(moves.join(' '));
    this.games++;
    let pos = startPos();
    for (const usi of moves.slice(0, this.depth)) {
      const k = posKey(pos);
      let node = this.tree.get(k);
      if (!node) this.tree.set(k, node = new Map());
      const s = node.get(usi) ?? [0, 0, 0];
      s[0]++;
      if (winner === 'sente') s[1]++;
      if (winner === 'gote') s[2]++;
      node.set(usi, s);
      const next = play(pos, usi);
      if (!next) break;
      pos = next;
    }
    return key.length > 0;
  }

  /** Writes { games, depth, minGames, tree: { posKey: { usi: [n, senteWins, goteWins] } } }. */
  async write(fileUrl, meta = {}) {
    const tree = {};
    let positions = 0;
    for (const [k, node] of this.tree) {
      const moves = {};
      for (const [usi, s] of node) if (s[0] >= this.minGames) moves[usi] = s;
      if (Object.keys(moves).length) { tree[k] = moves; positions++; }
    }
    await mkdir(new URL('.', fileUrl), { recursive: true });
    const json = JSON.stringify({ ...meta, games: this.games, depth: this.depth, minGames: this.minGames, tree });
    await writeFile(fileUrl, json);
    return { positions, bytes: json.length };
  }
}

export const sleep = ms => new Promise(r => setTimeout(r, ms));
