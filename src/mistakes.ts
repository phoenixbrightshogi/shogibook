// Common mistakes: moves that lishogi players under 1500 play often but that
// the engine says lose ground (public/data/mistakes.json, built every week by
// scripts/find-mistakes.mjs). Like Chessbook, Shogibook marks them with "!"
// and says why they are mistakes and how to punish them.
import { sideMark, sideName } from './app';
import type { Side } from './board';
import { moveLabel, play, posKey, replay, type Notation, type Pos } from './shogi';
import { esc } from './ui';

export interface Mistake {
  /** Games under 1500 with this move here, and its share of the games here (0 to 1). */
  n: number;
  share: number;
  /** How often the player who made this move went on to win, in percent. */
  score?: number;
  /** Centipawns lost compared with the engine's choice. */
  loss: number;
  best: string;
  /** The engine's punishing line, starting with the opponent's reply. */
  refute: string[];
  mate?: number;
  material?: { lost: string[]; gained: string[] };
  promotes?: 'bishop' | 'rook';
  /** Most common move here among stronger players. */
  strong?: string;
  trap?: { title: string; url: string };
}

interface MistakesFile {
  built: string;
  games: number;
  positions: Record<string, Record<string, Mistake>>;
}

let data: MistakesFile | null = null;
let loading: Promise<unknown> | undefined;

export function loadMistakes(): Promise<unknown> {
  return (loading ??= fetch('data/mistakes.json', { cache: 'no-cache' })
    .then(r => (r.ok ? r.json() : null))
    .catch(() => null)
    .then(d => { data = d; }));
}

export function mistakeAt(pos: Pos, usi: string): Mistake | undefined {
  return data?.positions[posKey(pos)]?.[usi];
}

/** The "! Common mistake" badge for a move, or ''. */
export function mistakeBadge(pos: Pos, usi: string): string {
  const m = mistakeAt(pos, usi);
  return m ? `<span class="badge blunder mistake-badge" title="${m.loss >= 600 ? 'A common blunder' : 'A common mistake'} by players under 1500">! Common mistake</span>` : '';
}

/** "?!" for a common mistake, "?" for a common blunder, as in annotated games. */
export function mistakeGlyph(pos: Pos, usi: string): string {
  const m = mistakeAt(pos, usi);
  if (!m) return '';
  return m.loss >= 600 || m.mate || m.material
    ? '<span class="glyph bad" title="Common mistake by players under 1500">?</span>'
    : '<span class="glyph dubious" title="Common inaccuracy by players under 1500">?!</span>';
}

/** One short line for the move table, such as "Common mistake: loses a rook". */
export function mistakeShort(pos: Pos, usi: string): string {
  const m = mistakeAt(pos, usi);
  if (!m) return '';
  const reason = m.mate ? `allows mate in ${m.mate}`
    : m.material ? `loses ${pieceList(m.material.lost)}${m.material.gained.length ? ` for ${pieceList(m.material.gained)}` : ''}`
    : m.promotes ? `lets the ${m.promotes} promote`
    : `gives away about ${m.loss} points`;
  return `Common mistake under 1500: ${reason}.`;
}

const PIECE: Record<string, string> = { pawn: 'pawn', lance: 'lance', knight: 'knight', silver: 'silver general', gold: 'gold general', bishop: 'bishop', rook: 'rook' };

function pieceList(roles: string[]): string {
  const counts = new Map<string, number>();
  for (const r of roles) counts.set(r, (counts.get(r) ?? 0) + 1);
  const words = [...counts].map(([r, n]) => (n === 1 ? `a ${PIECE[r]}` : `${n} ${PIECE[r]}s`));
  return words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0] ?? '';
}

function lineText(from: Pos, usis: string[], notation: Notation): string {
  const ps = replay(usis, from);
  return usis.slice(0, ps.length - 1).map((u, i) => `${sideMark(ps[i].turn)}${esc(moveLabel(ps[i], u, notation))}`).join(' ');
}

/**
 * The explanation shown after a common mistake: how often it is played, why
 * it is bad, and how to punish it. `pos` is the position before the mistake.
 */
export function mistakeWhy(pos: Pos, usi: string, notation: Notation, opts: { playButton?: boolean } = {}): string {
  const m = mistakeAt(pos, usi);
  const after = play(pos, usi);
  if (!m || !after) return '';
  const mover: Side = pos.turn;
  const other: Side = mover === 'sente' ? 'gote' : 'sente';
  const label = (p: Pos, u: string) => `${sideMark(p.turn)}${esc(moveLabel(p, u, notation))}`;
  const refute = m.refute.length ? lineText(after, m.refute.slice(0, 5), notation) : '';

  let why: string;
  if (m.mate) {
    why = `It allows mate in ${m.mate}: ${refute}.`;
  } else if (m.material) {
    const { lost, gained } = m.material;
    why = `After ${refute}, ${sideName(mover)} loses ${pieceList(lost)}${gained.length ? ` for ${pieceList(gained)}` : ''}.`;
  } else if (m.promotes) {
    why = `It lets ${sideName(other)}'s ${m.promotes} promote: ${refute}.`;
  } else {
    why = `The engine rates it about ${m.loss} points worse than ${label(pos, m.best)}. It expects ${refute}.`;
  }
  const how = m.score !== undefined ? ` and score ${m.score}% with it` : '';
  const better = m.strong && m.strong !== m.best
    ? `Better is ${label(pos, m.best)}; stronger players usually play ${label(pos, m.strong)}.`
    : `Better is ${label(pos, m.best)}.`;
  const punish = m.refute[0]
    ? `<div class="controls"><span class="small">Punish it with <strong>${label(after, m.refute[0])}</strong></span>${opts.playButton ? ` <button class="btn small" data-play="${m.refute[0]}">Play ${label(after, m.refute[0])}</button>` : ''}</div>`
    : '';
  return `<div class="mistake-box">
    <p class="small"><span class="badge blunder">! Common mistake</span> <strong>${label(pos, usi)}</strong> is played in ${Math.round(m.share * 100)}% of games here by players under 1500 (${m.n} games)${how}.</p>
    <p class="small">${why} ${better}</p>
    ${m.trap ? `<p class="small">This is the trap <a href="${esc(m.trap.url)}" target="_blank" rel="noopener">${esc(m.trap.title)}</a>.</p>` : ''}
    ${punish}
  </div>`;
}
