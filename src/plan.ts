// The plan after a line: the next few moves of the best line, drawn as arrows
// (yours in green, the opponent's expected replies in red) and listed in text.
import { sideMark } from './app';
import type { Arrow, Side } from './board';
import { moveLabel, play, type Notation, type Pos } from './shogi';
import { esc } from './ui';

/** Arrows for the first `max` moves of `side` in the plan, with the replies between them. */
export function planArrows(from: Pos, plan: string[], side: Side, max = 3): Arrow[] {
  const out: Arrow[] = [];
  let pos: Pos | undefined = from;
  let mine = 0;
  for (const usi of plan) {
    if (!pos) break;
    const own = pos.turn === side;
    if (own && mine === max) break;
    out.push({ usi, brush: own ? 'primary' : 'alternative0' });
    if (own) mine++;
    pos = play(pos, usi);
  }
  return out;
}

/** The plan as a numbered move list, starting from move number `startNo`. */
export function planHtml(from: Pos, plan: string[], side: Side, notation: Notation, startNo: number, note: string): string {
  let pos: Pos | undefined = from;
  const parts: string[] = [];
  plan.forEach((usi, i) => {
    if (!pos) return;
    const own = pos.turn === side;
    parts.push(`<span class="${own ? 'plan-own' : 'plan-opp'}"><span class="num">${startNo + i}.</span>${sideMark(pos.turn)}${esc(moveLabel(pos, usi, notation))}</span>`);
    pos = play(pos, usi);
  });
  return `<div class="plan-box"><p class="sb-label" style="padding:0">The plan</p><p class="small">${esc(note)}</p><div class="plan-moves">${parts.join(' ')}</div>
    <p class="muted small"><span class="plan-key own"></span>Your moves <span class="plan-key opp"></span>Likely replies</p></div>`;
}
