// Finds the holes in a repertoire: library replies you have not prepared
// for, and lines that stop right after an opponent move.
import type { Side } from './board';
import { bookIndex, type Opening } from './library';
import { edgesAt, isMine, walk, type Repertoire } from './repertoire';
import { posKey, type Pos } from './shogi';

export interface Gap {
  kind: 'book' | 'noreply';
  pos: Pos;
  path: string[];
  /** For 'book' gaps: the opponent move you have no answer for. */
  usi?: string;
  openings?: Opening[];
}

export function findGaps(rep: Repertoire, side: Side): Gap[] {
  const gaps: Gap[] = [];
  const book = bookIndex();
  for (const node of walk(rep).values()) {
    const edges = edgesAt(rep, node.pos);
    if (isMine(side, node.pos)) {
      if (!edges.length && node.path.length) gaps.push({ kind: 'noreply', pos: node.pos, path: node.path });
    } else {
      if (!edges.length && !node.path.length) continue;
      for (const b of book.get(posKey(node.pos)) ?? []) {
        if (!edges.some(e => e.usi === b.usi)) {
          gaps.push({ kind: 'book', pos: node.pos, path: node.path, usi: b.usi, openings: b.openings });
        }
      }
    }
  }
  return gaps.sort((a, b) => a.path.length - b.path.length);
}
