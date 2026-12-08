import { OPENINGS, type Opening } from './openings-data';
import { SENPOU_LINES, SENPOU_URL } from './senpouzukan-data';
import { play, posKey, startPos } from './shogi';

export { OPENINGS, type Opening };

export const senpouUrl = (ch: number) => `${SENPOU_URL}tactics${String(ch).padStart(3, '0')}.htm`;

/** Senpouzukan lines as library openings. Only the moves come from the site. */
export const SENPOU: Opening[] = SENPOU_LINES.map(l => ({
  id: `sz-${l.ch}-${l.fig}`,
  name: `${l.title} #${l.fig}`,
  japanese: '',
  category: 'Senpouzukan',
  group: l.group,
  summary: `Senpouzukan chapter ${l.ch}, diagram ${l.fig}. Some diagrams show a mistake and how to punish it, so check lines with the engine before adding them.`,
  moves: l.moves,
  source: senpouUrl(l.ch),
}));

export const ALL_OPENINGS: Opening[] = [...OPENINGS, ...SENPOU];

export interface BookMove {
  usi: string;
  openings: Opening[];
}

let index: Map<string, BookMove[]> | undefined;

/** Map from position key to the library moves played from that position. */
export function bookIndex(): Map<string, BookMove[]> {
  if (index) return index;
  index = new Map();
  for (const o of ALL_OPENINGS) {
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
  // Most widely shared moves first.
  for (const list of index.values()) list.sort((a, b) => b.openings.length - a.openings.length);
  return index;
}

export function openingById(id: string): Opening | undefined {
  return ALL_OPENINGS.find(o => o.id === id);
}

export function openingMoves(o: Opening): string[] {
  return o.moves.split(/\s+/);
}
