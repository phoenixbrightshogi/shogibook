import { sideMark, type App, type View } from '../app';
import { Board, type Side } from '../board';
import { OPENINGS, SENPOU, openingById, openingMoves, type Opening } from '../library';
import { SENPOU_GROUPS, SENPOU_URL } from '../senpouzukan-data';
import { addLine } from '../repertoire';
import { moveLabel, replay } from '../shogi';
import { esc, plural, toast } from '../ui';

const GROUP_EN: Record<string, string> = {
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
  for (const o of OPENINGS) groups.set(o.category, [...(groups.get(o.category) ?? []), o]);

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
  const panel = document.createElement('aside');
  panel.className = 'panel';
  el.append(col, panel);
  const notation = app.store.settings.notation;

  function render() {
    board.set(positions[ply], { orientation, interactive: false, lastUsi: moves[ply - 1] });
    panel.innerHTML = `
      <div class="panel-head"><a class="btn small ghost" href="#/library">Library</a></div>
      <h2>${esc(o!.name)} <span class="jp">${esc(o!.japanese)}</span></h2>
      <p class="small">${esc(o!.summary)}</p>
      ${o!.source ? `<p class="small"><a href="${esc(o!.source)}" target="_blank" rel="noopener">Read this chapter on Senpouzukan (Japanese)</a> · <a href="#/build/sente?line=${moves.join(',')}">Open in builder</a></p>` : ''}
      <div class="crumbs">${moves.map((u, i) => `<button class="crumb${i === ply - 1 ? ' on' : ''}${i >= ply ? ' ahead' : ''}" data-ply="${i + 1}"><span class="num">${i + 1}</span>${sideMark(positions[i].turn)}${esc(moveLabel(positions[i], u, notation))}</button>`).join('')}</div>
      <div class="controls">
        <button class="btn small ghost" data-nav="first">Start</button>
        <button class="btn small ghost" data-nav="back">Back</button>
        <button class="btn small ghost" data-nav="forward">Next</button>
        <button class="btn small ghost" data-nav="flip">Flip</button>
      </div>
      <div class="controls">
        <button class="btn" data-add="sente">Add to ☗ Sente</button>
        <button class="btn" data-add="gote">Add to ☖ Gote</button>
      </div>
      <p class="muted small">Use the arrow keys to step through the line.</p>`;
  }

  function goTo(n: number) { ply = Math.max(0, Math.min(n, moves.length)); render(); }

  panel.addEventListener('click', e => {
    const t = e.target as HTMLElement;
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
  };
  document.addEventListener('keydown', onKey);
  queueMicrotask(render);
  return { el, destroy() { document.removeEventListener('keydown', onKey); board.destroy(); } };
}
