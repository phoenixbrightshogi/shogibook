import { OPENINGS, type Opening } from './openings-data';
import { play, posKey, startPos } from './shogi';

export { OPENINGS, type Opening };

export interface BookMove {
  usi: string;
  openings: Opening[];
}

let index: Map<string, BookMove[]> | undefined;

/** Map from position key to the library moves played from that position. */
export function bookIndex(): Map<string, BookMove[]> {
  if (index) return index;
  index = new Map();
  for (const o of OPENINGS) {
    let pos = startPos();
    for (const usi of o.moves.split(/\s+/)) {
      const key = posKey(pos);
      const list = index.get(key) ?? [];
      let entry = list.find(b => b.usi === usi);
      if (!entry) list.push(entry = { usi, openings: [] });
      if (!entry.openings.includes(o)) entry.openings.push(o);
      index.set(key, list);
      const next = play(pos, usi);
      if (!next) break;
      pos = next;
    }
  }
  return index;
}

export function openingById(id: string): Opening | undefined {
  return OPENINGS.find(o => o.id === id);
}

export function openingMoves(o: Opening): string[] {
  return o.moves.split(/\s+/);
}
