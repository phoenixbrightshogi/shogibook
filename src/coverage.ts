// Finds the holes in a repertoire: library replies and replies common in
// your own games that you have not prepared for, and lines that stop right
// after an opponent move.
import type { Side } from './board';
import { movesAt } from './explorer';
import { bookIndex, type Opening } from './library';
import { edgesAt, isMine, walk, type Repertoire } from './repertoire';
import { posKey, type Pos } from './shogi';

/** A reply from your games counts as a gap when it was played this often. */
const MIN_SHARE = 0.1;
const MIN_GAMES = 3;

export interface Gap {
  kind: 'book' | 'games' | 'noreply';
  pos: Pos;
  path: string[];
  /** For 'book' and 'games' gaps: the opponent move you have no answer for. */
  usi?: string;
  openings?: Opening[];
  /** For 'games' gaps: how many of your games, and what share, reached this reply. */
  games?: number;
  share?: number;
}

export function findGaps(rep: Repertoire, side: Side): Gap[] {
  const gaps: Gap[] = [];
  const book = bookIndex();
  for (const node of walk(rep).values()) {
    const edges = edgesAt(rep, node.pos);
    if (isMine(side, node.pos)) {
      if (!edges.length && node.path.length) gaps.push({ kind: 'noreply', pos: node.pos, path: node.path });
      continue;
    }
    if (!edges.length && !node.path.length) continue;
    const have = (usi: string) => edges.some(e => e.usi === usi);
    const flagged = new Set<string>();
    for (const m of movesAt(node.pos)) {
      if (have(m.usi) || m.share < MIN_SHARE || m.n < MIN_GAMES) continue;
      flagged.add(m.usi);
      gaps.push({ kind: 'games', pos: node.pos, path: node.path, usi: m.usi, games: m.n, share: m.share });
    }
    for (const b of book.get(posKey(node.pos)) ?? []) {
      if (have(b.usi) || flagged.has(b.usi)) continue;
      gaps.push({ kind: 'book', pos: node.pos, path: node.path, usi: b.usi, openings: b.openings });
    }
  }
  // Most common replies from your games first, then by how early the gap appears.
  const weight = (g: Gap) => (g.kind === 'games' ? 0 : 1);
  return gaps.sort((a, b) => weight(a) - weight(b) || (b.games ?? 0) - (a.games ?? 0) || a.path.length - b.path.length);
}
