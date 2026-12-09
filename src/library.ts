import { OPENINGS, type Opening } from './openings-data';
import { SENPOU_LINES, SENPOU_URL } from './senpouzukan-data';
import { play, posKey, replay, startPos } from './shogi';
import { TRAP_LINES } from './studies-data';

export { OPENINGS, type Opening };

export const senpouUrl = (ch: number) => `${SENPOU_URL}tactics${String(ch).padStart(3, '0')}.htm`;

/** English names for the Senpouzukan groups. */
export const GROUP_EN: Record<string, string> = {
  '相掛かり／縦歩取り／ひねり飛車': 'Double Wing Attack, Vertical Pawn Capture, Twisting Rook',
  '矢倉戦法': 'Yagura',
  '角換り': 'Bishop Exchange',
  '横歩取り戦法': 'Side Pawn Capture',
  '四間飛車': 'Fourth File Rook',
  '三間飛車／石田流／鬼殺し': 'Third File Rook, Ishida, Onigoroshi',
  '向かい飛車': 'Opposing Rook',
  '中飛車': 'Central Rook',
  '相振り飛車': 'Double Ranging Rook',
  '左美濃': 'Left Mino',
  '藤井システム': 'Fujii System',
  '居飛車穴熊': 'Static Rook Anaguma',
  'その他': 'Other',
};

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
  sourceName: 'Senpouzukan (Japanese)',
}));

const titleCase = (s: string) => s.replace(/\b[a-z]/g, c => c.toUpperCase())
  .replace(/(?!^)\b(Vs|And|Of|The)\b/g, w => w.toLowerCase())
  .replace(/\b(\d)(rd|th|st|nd)\b/gi, '$1$2');

/** Lines from the lishogi study "Opening theory and traps". */
export const TRAPS: Opening[] = TRAP_LINES.map(t => ({
  id: t.id,
  name: titleCase(t.title) + (t.variation ? ` (variation from move ${t.branch})` : ''),
  japanese: '',
  category: 'Traps and ideas',
  summary: `${t.verdict ? `${t.verdict}. ` : ''}From the lishogi study "Opening theory and traps".`,
  moves: t.moves,
  source: t.url,
  sourceName: 'lishogi study',
}));

export const ALL_OPENINGS: Opening[] = [...OPENINGS, ...TRAPS, ...SENPOU];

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

/** Every library line that passes through each position (including the position after its last move). */
let through: Map<string, Opening[]> | undefined;

function linesThrough(): Map<string, Opening[]> {
  if (through) return through;
  through = new Map();
  for (const o of ALL_OPENINGS) {
    for (const p of replay(openingMoves(o))) {
      const k = posKey(p);
      const list = through.get(k);
      if (!list) through.set(k, [o]);
      else if (list[list.length - 1] !== o) list.push(o);
    }
  }
  return through;
}

export interface OpeningName {
  name: string;
  japanese?: string;
  /** Number of moves into the line where the name was found. */
  ply: number;
}

/**
 * Names the opening of a line, like Chessbook does: from the last position
 * backwards, the first position that a single library opening passes through,
 * or failing that, where most Senpouzukan lines share one group.
 */
export function openingNameAt(line: string[]): OpeningName | undefined {
  const positions = replay(line);
  const map = linesThrough();
  for (let i = positions.length - 1; i >= 1; i--) {
    const list = map.get(posKey(positions[i]));
    if (!list) continue;
    const core = list.filter(o => o.category !== 'Senpouzukan' && o.category !== 'Traps and ideas');
    if (core.length === 1) return { name: core[0].name, japanese: core[0].japanese || undefined, ply: i };
    const traps = list.filter(o => o.category === 'Traps and ideas');
    if (!core.length && traps.length && new Set(traps.map(t => t.name.replace(/ \(variation.*$/, ''))).size === 1) {
      return { name: traps[0].name.replace(/ \(variation.*$/, ''), ply: i };
    }
    const groups = new Map<string, number>();
    for (const o of list) if (o.group) groups.set(o.group, (groups.get(o.group) ?? 0) + 1);
    const total = [...groups.values()].reduce((a, b) => a + b, 0);
    const [top, n] = [...groups].sort((a, b) => b[1] - a[1])[0] ?? [];
    if (top && n / total >= 0.6 && total >= 3 && top !== 'その他') return { name: GROUP_EN[top] ?? top, japanese: top, ply: i };
  }
  return undefined;
}

const RANGING: Record<number, [string, string]> = {
  5: ['Central Rook', '中飛車'],
  6: ['Fourth File Rook', '四間飛車'],
  7: ['Third File Rook', '三間飛車'],
  8: ['Opposing Rook', '向かい飛車'],
};

/** Names a position by where the rooks stand: ranging rook openings are named after the rook's file. */
export function rookName(sfen: string): OpeningName | undefined {
  const ranks = sfen.split(' ')[0].split('/');
  const find = (ch: string): [number, number] | undefined => {
    for (let r = 0; r < 9; r++) {
      let file = 9;
      for (const c of ranks[r].replace(/\+./g, '+')) {
        if (/\d/.test(c)) { file -= Number(c); continue; }
        if (c === ch) return [file, r + 1];
        file--;
      }
    }
    return undefined;
  };
  const s = find('R');
  const g = find('r');
  // Sente's rook starts on 28; Gote's on 82 (seen from Gote, the same file numbers mirrored).
  const senteFile = s && s[1] >= 6 ? s[0] : undefined;
  const goteFile = g && g[1] <= 4 ? 10 - g[0] : undefined;
  const sr = senteFile && RANGING[senteFile];
  const gr = goteFile && RANGING[goteFile];
  if (sr && gr) return { name: 'Double Ranging Rook', japanese: '相振り飛車', ply: 0 };
  if (sr) return { name: sr[0], japanese: sr[1], ply: 0 };
  if (gr) return { name: gr[0], japanese: gr[1], ply: 0 };
  return undefined;
}

/** The opening name for a line: library first, then where the rooks stand. */
export function currentOpening(line: string[]): OpeningName | undefined {
  let n = line.length ? openingNameAt(line) : undefined;
  // Out of the library, trust the rook placement over an earlier library name.
  if (line.length) {
    const r = rookName(posKey(replay(line).at(-1)!));
    const outOfBook = !n || n.ply < line.length;
    if (r && r.name !== n?.name && (outOfBook || r.name === 'Double Ranging Rook')) n = { ...r, ply: line.length };
  }
  return n;
}

/**
 * What to say about a move in the move table: the opening it leads to, when
 * that name is new, and the library's one-line summary of that opening.
 */
export function moveInfo(line: string[], usi: string): { name?: string; japanese?: string; summary?: string } {
  const before = currentOpening(line);
  const after = currentOpening([...line, usi]);
  if (!after || after.name === before?.name) return {};
  const next = replay([...line, usi]).at(-1);
  const core = next ? (linesThrough().get(posKey(next)) ?? []).filter(o => o.category !== 'Senpouzukan' && o.category !== 'Traps and ideas') : [];
  const own = core.find(o => o.name === after.name);
  return { name: after.name, japanese: after.japanese, summary: own?.summary };
}

/** HTML strip with the opening name for a line, or "Starting position". */
export function openingStrip(line: string[]): string {
  const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const n = currentOpening(line);
  const label = n ? `${esc(n.name)}${n.japanese ? ` <span class="jp">${esc(n.japanese)}</span>` : ''}` : line.length ? '<span class="muted">Unnamed position</span>' : 'Starting position';
  return `<div class="opening-name" title="${n && n.ply < line.length ? `Last named at move ${n.ply}` : ''}">${label}</div>`;
}

export function openingById(id: string): Opening | undefined {
  return ALL_OPENINGS.find(o => o.id === id);
}

export function openingMoves(o: Opening): string[] {
  return o.moves.split(/\s+/);
}
