// The move table shared by the builder and the explorer, laid out like
// Chessbook's: move, opening name and a short description, how often the
// move is played, the engine's score, and the results bar.
import { sideMark } from './app';
import { DBS, dbMovesAt, type DbId } from './databases';
import type { Analysis } from './engine';
import { movesAt, type ExplorerMove } from './explorer';
import { bookIndex, moveInfo } from './library';
import { mistakeGlyph, mistakeShort } from './mistakes';
import { moveLabel, posKey, type Notation, type Pos } from './shogi';
import { esc, icon } from './ui';

export type Source = DbId | 'mine';

export interface TableRow {
  usi: string;
  /** In the user's repertoire. */
  saved?: boolean;
  /** Replaces the description, for example "Your answer: S-68". */
  note?: string;
  /** Short status label shown before the description. */
  status?: { text: string; kind: 'ok' | 'need' };
}

export interface TableOptions {
  pos: Pos;
  line: string[];
  rows: TableRow[];
  source: Source;
  /** Column heading for the frequency, such as "Pros" or "Peers". */
  freqLabel: string;
  analysis?: Analysis;
  evals: boolean;
  notation: Notation;
  showAll: boolean;
  limit?: number;
  /** Shown above the table on the left, such as "Potential moves". */
  title: string;
}

export function sourceMoves(source: Source, pos: Pos): ExplorerMove[] {
  return source === 'mine' ? movesAt(pos) : dbMovesAt(source, pos);
}

/** Engine scores per move from a MultiPV analysis, in centipawns for Sente. */
function evalsFrom(a: Analysis | undefined, pos: Pos): Map<string, { cp?: number; mate?: number }> {
  const out = new Map<string, { cp?: number; mate?: number }>();
  if (!a) return out;
  const flip = pos.turn === 'sente' ? 1 : -1;
  for (const l of a.lines) {
    if (!l.pv[0] || out.has(l.pv[0])) continue;
    out.set(l.pv[0], l.mate !== undefined ? { mate: l.mate * flip } : { cp: (l.cp ?? 0) * flip });
  }
  return out;
}

function evalChip(e: { cp?: number; mate?: number } | undefined, waiting: boolean): string {
  if (!e) return waiting ? '<span class="eval-chip none">...</span>' : '<span class="eval-chip none"></span>';
  if (e.mate !== undefined) return `<span class="eval-chip ${e.mate > 0 ? 'sente' : 'gote'}">M${Math.abs(e.mate)}</span>`;
  const v = (e.cp ?? 0) / 100;
  const text = `${v > 0 ? '+' : v < 0 ? '-' : ''}${Math.abs(v).toFixed(1)}`;
  return `<span class="eval-chip ${v >= 0 ? 'sente' : 'gote'}">${text}</span>`;
}

function resultBar(m: ExplorerMove | undefined): string {
  if (!m || !m.n) return '';
  const s = Math.round((m.s / m.n) * 100);
  const g = Math.round((m.g / m.n) * 100);
  const d = Math.max(0, 100 - s - g);
  return `<span class="res" title="Sente won ${s}%, Gote won ${g}%${d ? `, other ${d}%` : ''} (${m.n} games)">
    <span class="s" style="width:${Math.max(s, 18)}%">${s}</span>${d ? `<span class="d" style="width:${d}%"></span>` : ''}<span class="g" style="width:${Math.max(g, 18)}%">${g}</span>
  </span>`;
}

/** Merges candidate moves and orders them by how often they are played. */
export function orderRows(rows: TableRow[], freq: ExplorerMove[]): TableRow[] {
  const seen = new Map<string, TableRow>();
  for (const r of rows) {
    const had = seen.get(r.usi);
    seen.set(r.usi, had ? { ...had, ...r, saved: had.saved || r.saved } : r);
  }
  const n = (usi: string) => freq.find(m => m.usi === usi)?.n ?? 0;
  return [...seen.values()].sort((a, b) => n(b.usi) - n(a.usi) || Number(!!b.saved) - Number(!!a.saved));
}

/** Book moves here, for the candidate list. */
export function bookRows(pos: Pos): TableRow[] {
  return (bookIndex().get(posKey(pos)) ?? []).map(b => ({ usi: b.usi }));
}

export function moveTable(o: TableOptions): string {
  const freq = sourceMoves(o.source, o.pos);
  const evals = evalsFrom(o.analysis, o.pos);
  const waiting = o.evals && !o.analysis?.lines.length;
  const limit = o.limit ?? 6;
  const shown = o.showAll ? o.rows : o.rows.slice(0, limit);
  const num = o.line.length + 1;
  const head = `<div class="mt-head"><span>${esc(o.title)}</span><span title="${esc(o.source === 'mine' ? 'Your games' : DBS[o.source].name)}">${esc(o.freqLabel)}</span><span>${o.evals ? 'Eval' : ''}</span><span>Results</span></div>`;
  const body = shown.map(r => {
    const m = freq.find(x => x.usi === r.usi);
    const info = moveInfo(o.line, r.usi);
    const mistake = mistakeShort(o.pos, r.usi);
    const parts = [
      r.status ? `<span class="status-tag ${r.status.kind}">${esc(r.status.text)}</span>` : '',
      mistake ? `<span class="tag bad">${esc(mistake)}</span>` : r.note ? esc(r.note) : info.summary ? esc(info.summary) : '',
    ].filter(Boolean).join(' ');
    return `<div class="mt-row${r.saved ? ' saved' : ''}" data-usi="${r.usi}" role="button" tabindex="0">
      <span class="mt-move"><span class="num">${num}.</span>${sideMark(o.pos.turn)}${esc(moveLabel(o.pos, r.usi, o.notation))}${mistakeGlyph(o.pos, r.usi)}</span>
      <span>
        ${info.name ? `<span class="mt-name">${esc(info.name)}${info.japanese ? `<span class="jp">${esc(info.japanese)}</span>` : ''}</span>` : ''}
        ${parts ? `<span class="mt-desc">${parts}</span>` : ''}
        ${r.saved ? `<span class="mt-desc"><span class="status-tag ok">${icon('check').replace('class="icon"', 'class="icon" style="display:inline;width:12px;height:12px;vertical-align:-1px"')} In your repertoire</span></span>` : ''}
      </span>
      <span class="mt-cell">${m ? `${Math.max(1, Math.round(m.share * 100))}%` : ''}</span>
      <span class="mt-cell">${o.evals ? evalChip(evals.get(r.usi), waiting) : ''}</span>
      <span class="mt-cell">${resultBar(m)}</span>
    </div>`;
  }).join('');
  const more = o.rows.length > limit
    ? `<button class="sb-show-more" data-show-more>${o.showAll ? 'Show fewer' : `Show ${o.rows.length - limit} more`}</button>`
    : '';
  return `<div class="mt">${head}${body}${more}</div>`;
}
