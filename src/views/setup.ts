// First-visit tutorial: a few questions, one per screen, that end with a first
// opening added to the repertoire and the castle that goes with it.
import { sideMark, sideName, type App, type View } from '../app';
import { Board, type Side } from '../board';
import { castleById } from '../castles';
import { OPENINGS, openingMoves } from '../library';
import { planArrows, planHtml } from '../plan';
import { addLine } from '../repertoire';
import { replay } from '../shogi';
import { esc, icon } from '../ui';

type Style = 'static' | 'ranging';

const RATINGS: [number, string, string][] = [
  [1200, 'Under 1500', 'New to shogi or still learning the openings'],
  [1700, '1500 to 2000', 'You know the main openings and castles'],
  [2200, '2000 or more', 'Strong club player or above'],
  [1200, 'I don\'t know yet', 'We will use games between players under 1500'],
];

/** Library openings that give each side each style. */
function openingsFor(side: Side, style: Style) {
  const cats = side === 'sente'
    ? style === 'static' ? ['Double Static Rook', 'Static Rook vs Ranging Rook'] : ['Ranging Rook (Sente)']
    : style === 'static' ? ['Double Static Rook'] : ['Static Rook vs Ranging Rook'];
  return OPENINGS.filter(o => cats.includes(o.category));
}

/** The castle to learn first for a style. */
const CASTLE_FOR: Record<Style, string> = { static: 'boat', ranging: 'mino' };

export function setupView(app: App): View {
  const el = document.createElement('div');
  el.className = 'layout';
  const board = new Board({ onMove: () => {} });
  const col = document.createElement('section');
  col.className = 'board-col';
  col.appendChild(board.el);
  const panel = document.createElement('div');
  panel.className = 'panel';
  el.append(col, panel);

  let step = 0;
  let side: Side = 'sente';
  let style: Style = 'static';
  let openingId = '';
  const STEPS = 4;

  const row = (attrs: string, title: string, desc: string, badge = '') =>
    `<button class="sb-item" ${attrs}>${badge}<span class="grow"><span class="title">${title}</span><span class="desc">${desc}</span></span><span class="chev">${icon('forward')}</span></button>`;

  function render() {
    const o = OPENINGS.find(x => x.id === openingId);
    const end = o ? replay(openingMoves(o)).at(-1)! : replay([])[0];
    const plan = step === 4 && o?.plan ? o.plan.split(' ') : [];
    board.set(end, { orientation: side, interactive: false, arrows: plan.length ? planArrows(end, plan, side) : [] });
    const progress = `<div class="progress" aria-label="Step ${step + 1} of ${STEPS + 1}"><div style="width:${Math.round((step / STEPS) * 100)}%"></div></div>`;
    let body = '';
    if (step === 0) {
      body = `<div class="sb-top"><p class="step-meta">Step 1 of ${STEPS}</p><h1>What is your rating?</h1>
        <p>Your rating decides which opponent moves count as likely. Players under 1500 make different moves than strong players, so you prepare for the moves you will actually face.</p></div>
        <div class="sb-list">${RATINGS.map(([r, t, d], i) => row(`data-rating="${r}" data-i="${i}"`, esc(t), esc(d))).join('')}</div>`;
    } else if (step === 1) {
      body = `<div class="sb-top"><p class="step-meta">Step 2 of ${STEPS}</p><h1>Which side first?</h1>
        <p>You build one repertoire for each side. Start with one; you can add the other any time.</p></div>
        <div class="sb-list">
          ${row('data-side="sente"', 'Sente (Black)', 'You move first and choose the opening.', `<span class="side-badge sente">${sideMark('sente')}</span>`)}
          ${row('data-side="gote"', 'Gote (White)', 'You move second and answer what Sente plays.', `<span class="side-badge gote">${sideMark('gote')}</span>`)}
        </div>`;
    } else if (step === 2) {
      body = `<div class="sb-top"><p class="step-meta">Step 3 of ${STEPS}</p><h1>How do you like to play?</h1>
        <p>Shogi openings split into two families, decided by where your rook goes. Not sure? Static rook is the most played; ranging rook is easier to learn because your plan is the same in most games.</p></div>
        <div class="sb-list">
          ${row('data-style="static"', 'Static rook', 'Keep the rook on its file and attack on the right. Usually with a Yagura or Boat castle.')}
          ${row('data-style="ranging"', 'Ranging rook', 'Swing the rook to the left and castle the king on the right, usually in a Mino.')}
        </div>`;
    } else if (step === 3) {
      body = `<div class="sb-top"><p class="step-meta">Step 4 of ${STEPS}</p><h1>Pick your first opening</h1>
        <p>As ${esc(sideName(side))} with a ${style} rook. Each one adds its main line to your repertoire; you extend it from there.</p></div>
        <div class="sb-list">${openingsFor(side, style).map(x => row(`data-opening="${x.id}"`, `${esc(x.name)} <span class="muted small">${esc(x.japanese)}</span>`, esc(x.summary))).join('')}</div>`;
    } else {
      const c = castleById(CASTLE_FOR[style]);
      body = `<div class="sb-top"><h1>Your Shogibook is ready</h1>
        <p>The ${esc(o?.name ?? 'opening')} line is now in your ${esc(sideName(side))} repertoire. The board shows where it ends.</p></div>
        <div class="sb-body">
          ${plan.length ? planHtml(end, plan, side, app.store.settings.notation, openingMoves(o!).length + 1, 'Where the game goes next, from the engine. The green arrows show your next moves; the red ones are the replies to expect.') : ''}
          <p class="sb-label" style="padding:0">What to do next</p>
          <p><strong>1. Build it out.</strong> Open the builder to see what opponents at your level play at each move, and pick your answers. Moves marked "Needs a response" are gaps.</p>
          <p><strong>2. Practice.</strong> Shogibook quizzes you on your moves and brings each one back just before you would forget it.</p>
          ${c ? `<p><strong>3. Learn your castle.</strong> With a ${style} rook, the ${esc(c.name)} is the castle to learn first. The castle trainer has you build it while an opponent builds theirs.</p>` : ''}
        </div>
        <div class="sb-actions">
          <a class="sb-action primary" href="#/build/${side}?line=${openingMoves(o!).join(',')}">Build out your repertoire<span>${icon('forward')}</span></a>
          <a class="sb-action" href="#/train/${side}">Practice the new moves<span>${icon('forward')}</span></a>
          ${c ? `<a class="sb-action" href="#/castles?side=${side}&c=${c.id}">Learn the ${esc(c.name)}<span>${icon('forward')}</span></a>` : ''}
        </div>`;
    }
    panel.innerHTML = `${progress}${body}${step > 0 && step < STEPS ? `<div class="sb-actions"><button class="sb-action" data-back>Back a step</button></div>` : ''}`;
  }

  panel.addEventListener('click', e => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!t) return;
    const d = t.dataset;
    if ('back' in d) step--;
    else if (d.rating) { app.store.settings.rating = Number(d.rating); app.persist(); step = 1; }
    else if (d.side) { side = d.side as Side; step = 2; }
    else if (d.style) { style = d.style as Style; step = 3; }
    else if (d.opening) {
      const o = OPENINGS.find(x => x.id === d.opening);
      if (!o) return;
      openingId = o.id;
      addLine(app.store[side], side, openingMoves(o));
      app.store.settings.setupDone = true;
      app.persist();
      step = 4;
    } else return;
    render();
  });

  queueMicrotask(render);
  return { el, destroy() { board.destroy(); } };
}
