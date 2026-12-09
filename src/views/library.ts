import { planArrows, planHtml } from '../plan';
import { sideMark, sideName, type App, type View } from '../app';
import { Board, type Side } from '../board';
import { GROUP_EN, OPENINGS, SENPOU, TRAPS, openingById, openingMoves, type Opening } from '../library';
import { SENPOU_GROUPS, SENPOU_URL } from '../senpouzukan-data';
import { addLine } from '../repertoire';
import { moveLabel, replay } from '../shogi';
import { esc, icon, plural, toast } from '../ui';

function addTo(app: App, o: Opening, side: Side) {
  const n = addLine(app.store[side], side, openingMoves(o));
  app.persist();
  toast(n ? `Added ${plural(n, 'move')} to your ${side === 'sente' ? 'Sente' : 'Gote'} repertoire` : 'Already in your repertoire');
}

function preview(o: Opening, notation: App['store']['settings']['notation'], count = 8): string {
  const moves = openingMoves(o);
  const ps = replay(moves);
  return moves.slice(0, count).map((u, i) => `${sideMark(ps[i].turn)}${esc(moveLabel(ps[i], u, notation))}`).join(' ') + (moves.length > count ? ' ...' : '');
}

export function libraryView(app: App): View {
  const el = document.createElement('div');
  el.className = 'page';
  const groups = new Map<string, Opening[]>();
  for (const o of [...OPENINGS, ...TRAPS]) groups.set(o.category, [...(groups.get(o.category) ?? []), o]);

  el.innerHTML = `
    <section class="hero slim">
      <div>
        <h1>Opening library</h1>
        <p class="muted">Main lines of the most common openings. Add a line to your Sente or Gote repertoire, then build on it.</p>
      </div>
    </section>
    ${[...groups].map(([cat, list]) => `
      <h2 class="group">${esc(cat)}</h2>
      <section class="grid-2">
        ${list.map(o => `
          <div class="card opening">
            <div class="op-head">
              <h3>${esc(o.name)}</h3><span class="jp">${esc(o.japanese)}</span>
            </div>
            <p class="small">${esc(o.summary)}</p>
            <p class="moves small muted">${preview(o, app.store.settings.notation)}</p>
            <div class="controls">
              <a class="btn small ghost" href="#/library/${o.id}">View</a>
              <button class="btn small" data-add="sente" data-id="${o.id}">Add to ☗ Sente</button>
              <button class="btn small" data-add="gote" data-id="${o.id}">Add to ☖ Gote</button>
            </div>
          </div>`).join('')}
      </section>`).join('')}
    ${senpouSection()}`;

  function senpouSection(): string {
    if (!SENPOU.length) return '';
    const groupsHtml = SENPOU_GROUPS.map(g => {
      const lines = SENPOU.filter(o => o.group === g);
      if (!lines.length) return '';
      const chapters = new Map<string, Opening[]>();
      for (const o of lines) {
        const ch = o.source!;
        chapters.set(ch, [...(chapters.get(ch) ?? []), o]);
      }
      return `<details class="card sz-group">
        <summary><strong>${esc(GROUP_EN[g] ?? g)}</strong> <span class="jp">${GROUP_EN[g] ? esc(g) : ''}</span> <span class="muted small">${plural(chapters.size, 'chapter')} · ${plural(lines.length, 'line')}</span></summary>
        ${[...chapters].map(([url, list]) => `<div class="sz-chapter">
          <a class="sz-title" href="${esc(url)}" target="_blank" rel="noopener" title="Read the chapter on Senpouzukan (Japanese)">${esc(list[0].name.replace(/ #\d+$/, ''))}</a>
          <span class="sz-figs">${list.map(o => `<a class="chip" href="#/library/${o.id}" title="${esc(preview(o, app.store.settings.notation, 6))}">${o.id.split('-')[2]}</a>`).join('')}</span>
        </div>`).join('')}
      </details>`;
    }).join('');
    return `
      <h2 class="group">Senpouzukan 戦法図鑑</h2>
      <p class="muted small">${plural(SENPOU.length, 'line')} from <a href="${SENPOU_URL}" target="_blank" rel="noopener">Senpouzukan</a>, a free Japanese opening guide by Chidorigin (千鳥銀). Only the moves are included here; read each chapter on the original site for the explanations. Numbers are diagrams within a chapter. Some diagrams show a mistake and how to punish it, so check a line with the engine before you add it.</p>
      <section class="sz-groups">${groupsHtml}</section>`;
  }

  el.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-add]');
    if (!b) return;
    const o = openingById(b.dataset.id!);
    if (o) addTo(app, o, b.dataset.add as Side);
  });
  return { el };
}

export function openingView(app: App, id: string): View {
  const o = openingById(id);
  const el = document.createElement('div');
  if (!o) {
    el.className = 'page';
    el.innerHTML = `<p>That opening was not found. <a href="#/library">Back to the library</a></p>`;
    return { el };
  }
  el.className = 'layout';
  const moves = openingMoves(o);
  const positions = replay(moves);
  let ply = 0;
  let orientation: Side = 'sente';
  const board = new Board({ onMove: () => render() });
  const col = document.createElement('section');
  col.className = 'board-col';
  col.appendChild(board.el);
  const controls = document.createElement('div');
  controls.className = 'board-controls';
  col.appendChild(controls);
  const panel = document.createElement('div');
  panel.className = 'panel';
  el.append(col, panel);
  const notation = app.store.settings.notation;

  function render() {
    const plan = o!.plan?.split(' ') ?? [];
    const atEnd = ply === moves.length && plan.length > 0;
    board.set(positions[ply], { orientation, interactive: false, lastUsi: moves[ply - 1], arrows: atEnd ? planArrows(positions[ply], plan, orientation) : [] });
    controls.innerHTML = `
      <button data-nav="first" title="Start position" aria-label="Start position" ${ply ? '' : 'disabled'}>${icon('first')}</button>
      <button data-nav="back" title="Back (Left arrow)" aria-label="Back" ${ply ? '' : 'disabled'}>${icon('back')}</button>
      <button data-nav="forward" title="Forward (Right arrow)" aria-label="Forward" ${ply < moves.length ? '' : 'disabled'}>${icon('forward')}</button>
      <button data-nav="flip" title="Flip board" aria-label="Flip board">${icon('flip')}</button>`;
    panel.innerHTML = `
      <div class="sb-top">
        <p class="step-meta">${esc(o!.category)}</p>
        <h1>${esc(o!.name)} <span class="muted" style="font-size:18px;font-weight:500">${esc(o!.japanese)}</span></h1>
        <p>${esc(o!.summary)}</p>
        ${o!.source ? `<p class="small"><a href="${esc(o!.source)}" target="_blank" rel="noopener">Read this on ${esc(o!.sourceName ?? 'the original site')}</a></p>` : ''}
      </div>
      <div class="moves-line">${moves.map((u, i) => `<button class="${i === ply - 1 ? 'on' : ''}" data-ply="${i + 1}" style="${i >= ply ? 'opacity:.55' : ''}"><span class="num">${i + 1}.</span>${sideMark(positions[i].turn)}${esc(moveLabel(positions[i], u, notation))}</button>`).join('')}</div>
      <div class="sb-body">
        ${atEnd
          ? planHtml(positions[ply], plan, orientation, notation, moves.length + 1, `The engine's best line from here. Green arrows are ${sideName(orientation)}'s next moves; flip the board to see the plan for the other side.`)
          : plan.length ? `<p class="small muted">Step to the last move (or press End) to see the plan, with arrows for where the attack goes.</p>` : ''}
      </div>
      <div class="sb-actions">
        ${plan.length && !atEnd ? `<button class="sb-action primary" data-ply="${moves.length}">Show the plan at the end of the line<span>${icon('forward')}</span></button>` : ''}
        <button class="sb-action" data-add="sente">Add to your ${sideMark('sente')} Sente repertoire<span>${icon('forward')}</span></button>
        <button class="sb-action" data-add="gote">Add to your ${sideMark('gote')} Gote repertoire<span>${icon('forward')}</span></button>
        <a class="sb-action" href="#/build/${orientation}?line=${moves.slice(0, ply).join(',')}">Open this position in the builder<span>${icon('forward')}</span></a>
      </div>
      <p class="muted small sb-body">Use the arrow keys to step through the line.</p>`;
  }

  function goTo(n: number) { ply = Math.max(0, Math.min(n, moves.length)); render(); }

  el.addEventListener('click', e => {
    const t = e.target as HTMLElement;
    if (t.closest('.sg-board, .hand')) return;
    const add = t.closest<HTMLElement>('[data-add]');
    if (add) return addTo(app, o, add.dataset.add as Side);
    const c = t.closest<HTMLElement>('[data-ply]');
    if (c) return goTo(Number(c.dataset.ply));
    const n = t.closest<HTMLElement>('[data-nav]')?.dataset.nav;
    if (n === 'first') goTo(0);
    else if (n === 'back') goTo(ply - 1);
    else if (n === 'forward') goTo(ply + 1);
    else if (n === 'flip') { orientation = orientation === 'sente' ? 'gote' : 'sente'; render(); }
  });
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowLeft') goTo(ply - 1);
    else if (e.key === 'ArrowRight') goTo(ply + 1);
    else if (e.key === 'Home') goTo(0);
    else if (e.key === 'End') goTo(moves.length);
  };
  document.addEventListener('keydown', onKey);
  queueMicrotask(render);
  return { el, destroy() { document.removeEventListener('keydown', onKey); board.destroy(); } };
}
