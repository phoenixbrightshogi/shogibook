import { lineParam, SIDES, sideMark, sideName, type App, type View } from '../app';
import { findGaps } from '../coverage';
import { stats } from '../repertoire';
import { moveLabel } from '../shogi';
import { esc, plural } from '../ui';

export function homeView(app: App): View {
  const el = document.createElement('div');
  el.className = 'page';
  const notation = app.store.settings.notation;

  const data = SIDES.map(side => ({ side, s: stats(app.store[side], side), gaps: findGaps(app.store[side], side) }));
  const totalDue = data.reduce((n, d) => n + d.s.due + d.s.fresh, 0);
  const totalMoves = data.reduce((n, d) => n + d.s.myMoves, 0);

  const cards = data.map(({ side, s, gaps }) => `
    <div class="card rep-card">
      <div class="rep-top">
        <span class="side-badge ${side}">${sideMark(side)}</span>
        <div>
          <h2>${sideName(side)} repertoire</h2>
          <p class="muted small">${side === 'sente' ? 'You move first' : 'You move second'}</p>
        </div>
      </div>
      <div class="stat-row">
        <div class="stat"><span class="num">${s.myMoves}</span><span class="label">Your moves</span></div>
        <div class="stat"><span class="num">${s.theirMoves}</span><span class="label">Replies prepared</span></div>
        <div class="stat"><span class="num ${s.due + s.fresh ? 'hot' : ''}">${s.due + s.fresh}</span><span class="label">To review</span></div>
        <div class="stat"><span class="num">${gaps.length}</span><span class="label">Gaps</span></div>
      </div>
      <div class="controls">
        <a class="btn" href="#/train/${side}">Train</a>
        <a class="btn ghost" href="#/build/${side}">Edit</a>
      </div>
    </div>`).join('');

  const gapRows = data.flatMap(({ side, gaps }) => gaps.slice(0, 6).map(g => {
    const target = g.usi ? [...g.path, g.usi] : g.path;
    const what = g.kind === 'games'
      ? `No answer to ${esc(moveLabel(g.pos, g.usi!, notation))} <span class="muted">(played in ${Math.round((g.share ?? 0) * 100)}% of your games here, ${plural(g.games ?? 0, 'game')})</span>`
      : g.kind === 'book'
        ? `No answer to ${esc(moveLabel(g.pos, g.usi!, notation))}${g.openings?.length ? ` <span class="muted">(${esc(g.openings.slice(0, 2).map(o => o.name).join(', '))})</span>` : ''}`
        : 'Line ends after the opponent\'s move';
    return `<a class="row link" href="#/build/${side}${lineParam(target)}">
      <span class="move">${sideMark(side)} ${sideName(side)}</span>
      <span class="meta">${what} · ${g.path.length ? `after ${plural(g.path.length, 'move')}` : 'at the start'}</span>
    </a>`;
  })).join('');

  el.innerHTML = `
    <section class="hero">
      <div>
        <h1>Your shogi openings, memorized.</h1>
        <p class="muted">Build a repertoire for Sente and Gote, then train it with spaced repetition until every move is automatic.</p>
      </div>
      <div class="controls">
        ${totalMoves
          ? `<a class="btn big" href="#/train/all">${totalDue ? `Review ${plural(totalDue, 'move')}` : 'Practice'}</a>`
          : `<a class="btn big" href="#/library">Start from the opening library</a>`}
      </div>
    </section>
    <section class="grid-2">${cards}</section>
    ${gapRows ? `<section class="card">
      <h2>Gaps to fill</h2>
      <p class="muted small">Common replies from your games and library replies you have no answer for, and lines that stop after the opponent moves.</p>
      ${gapRows}
    </section>` : ''}
    ${!totalMoves ? `<section class="card how">
      <h2>How it works</h2>
      <ol>
        <li><strong>Build.</strong> Play moves on the board to add them to your Sente or Gote repertoire, or add whole lines from the library.</li>
        <li><strong>Train.</strong> Shogibook plays the opponent's moves. You play yours from memory.</li>
        <li><strong>Repeat.</strong> Moves you miss come back sooner. Moves you know come back less often.</li>
      </ol>
    </section>` : ''}`;
  return { el };
}
