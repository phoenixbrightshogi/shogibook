import { sideMark, type App, type View } from '../app';
import { Board, type Arrow, type Side } from '../board';
import { CASTLES, cardFor, cardKey, castleById, learningOrder, missing, nextCastle, playOwn, startFor, targets, type Castle } from '../castles';
import { moveLabel, type Pos } from '../shogi';
import { describeDue, grade, isDue, isNew } from '../srs';
import { esc, plural, toast } from '../ui';

const LETTER: Record<string, [string, string]> = {
  king: ['K', '玉'], gold: ['G', '金'], silver: ['S', '銀'], knight: ['N', '桂'],
  lance: ['L', '香'], pawn: ['P', '歩'], bishop: ['B', '角'], rook: ['R', '飛'],
};

/** Small diagram of the finished castle, seen from the player's side. */
function diagram(c: Castle, notation: 'western' | 'japanese', done: Set<string>): string {
  const ts = targets(c, 'sente');
  const rows = 'efghi';
  let html = '<div class="castle-diagram" aria-label="Target castle">';
  for (const r of rows) {
    for (let f = 9; f >= 1; f--) {
      const t = ts.find(x => x.key === `${f}${r}`);
      const label = t ? LETTER[t.role][notation === 'japanese' ? 1 : 0] : '';
      html += `<span class="cd-sq${t ? ' has' : ''}${t && done.has(t.key) ? ' done' : ''}">${label}</span>`;
    }
  }
  return html + '</div>';
}

export function castlesView(app: App, initialSide: Side, initialId?: string): View {
  const el = document.createElement('div');
  el.className = 'layout';
  let side: Side = initialSide;
  const cards = app.store.castles;
  let castle: Castle | undefined = (initialId && castleById(initialId)) || nextCastle(cards, side) || learningOrder()[0];
  let history: Pos[] = [];
  let usis: string[] = [];
  let pos = startFor(side);
  let hint = false;
  let solved = false;
  let graded = false;
  let result = '';
  const notation = () => app.store.settings.notation;

  const board = new Board({ onMove: usi => move(usi) });
  const col = document.createElement('section');
  col.className = 'board-col';
  col.appendChild(board.el);
  const panel = document.createElement('div');
  panel.className = 'panel';
  el.append(col, panel);

  function reset() {
    pos = startFor(side);
    history = [];
    usis = [];
    hint = false;
    solved = false;
    graded = false;
    result = '';
  }

  function load(c: Castle | undefined) {
    castle = c;
    reset();
    history.length = 0;
    const id = castle ? `&c=${castle.id}` : '';
    window.history.replaceState(null, '', `#/castles?side=${side}${id}`);
    render();
  }

  function move(usi: string) {
    if (!castle || solved) return render();
    const next = playOwn(pos, usi, side);
    if (!next) return render();
    history.push(pos);
    usis.push(moveLabel(pos, usi, notation()));
    pos = next;
    if (!missing(pos, targets(castle, side)).length) finish();
    render();
  }

  function finish() {
    if (!castle) return;
    solved = true;
    const par = castle.par ?? 25;
    const good = !hint && usis.length <= par + 3;
    if (!graded) {
      cards[cardKey(castle, side)] = grade(cardFor(cards, castle, side), good);
      app.persist();
      graded = true;
    }
    result = good
      ? `Built in ${plural(usis.length, 'move')}${castle.par ? ` (the study does it in ${castle.par})` : ''}. Well done.`
      : hint
        ? `Built with a hint. This castle comes back soon for another try.`
        : `Built in ${plural(usis.length, 'move')}, more than the ${castle.par} the study needs. It comes back soon so you can do it faster.`;
  }

  function arrows(): Arrow[] {
    if (!castle || (!hint && !solved)) return [];
    return missing(pos, targets(castle, side)).map(t => ({ usi: t.key, brush: 'alternative1', piece: { role: t.role, color: t.color } }));
  }

  function statusFor(c: Castle, s: Side): string {
    const card = cards[cardKey(c, s)];
    if (!card || isNew(card)) return '<span class="muted">New</span>';
    return isDue(card) ? '<span class="due">Due</span>' : `<span class="muted">${esc(describeDue(card))}</span>`;
  }

  function render() {
    board.set(pos, { orientation: side, interactive: !!castle && !solved, arrows: arrows() });
    const c = castle;
    const ts = c ? targets(c, side) : [];
    const left = c ? missing(pos, ts) : [];
    const done = new Set(c ? targets(c, 'sente').filter((_, i) => !left.includes(ts[i])).map(t => t.key) : []);
    const dueCount = (s: Side) => CASTLES.filter(x => { const k = cards[cardKey(x, s)]; return k && !isNew(k) && isDue(k); }).length;

    panel.innerHTML = `
      <div class="sb-top">
        <div class="side-switch">
          <a href="#/castles?side=sente" class="${side === 'sente' ? 'on' : ''}" data-side="sente">☗ Sente${dueCount('sente') ? ` · ${dueCount('sente')}` : ''}</a>
          <a href="#/castles?side=gote" class="${side === 'gote' ? 'on' : ''}" data-side="gote">☖ Gote${dueCount('gote') ? ` · ${dueCount('gote')}` : ''}</a>
        </div>
        ${c ? `<h1 style="margin-top:18px">Build the ${esc(c.name)}</h1>` : '<h1 style="margin-top:18px">Castle trainer</h1>'}
      </div>
      ${c ? `
      <div class="sb-body">
        <p>Build this castle from the starting position. Your opponent stands still, so only your pieces move.${c.par ? ` The study builds it in ${plural(c.par, 'move')}.` : ''}</p>
        ${diagram(c, notation(), done)}
        <p class="small">${solved ? `<span class="ok">${esc(result)}</span>` : `${plural(usis.length, 'move')} played · ${plural(left.length, 'piece')} still to place`}</p>
        ${usis.length ? `<p class="moves small muted">${usis.map((u, i) => `${i + 1}. ${sideMark(side)}${esc(u)}`).join(' ')}</p>` : ''}
        <p class="muted small">${c.precursor ? `Builds on: ${esc(c.precursor)}. ` : ''}${c.evolutions && !/^none/i.test(c.evolutions[0]) ? `Can grow into: ${esc(c.evolutions.join(', '))}. ` : ''}<a href="${esc(c.url)}" target="_blank" rel="noopener">Read about it on lishogi</a></p>
      </div>
      <div class="sb-actions">
        ${solved
          ? '<button class="sb-action primary" data-act="next">Next castle</button><button class="sb-action" data-act="again">Build it again</button>'
          : `<button class="sb-action" data-act="hint" ${hint ? 'disabled' : ''}>I don't know, show where the pieces go</button>
             <button class="sb-action" data-act="undo" ${history.length ? '' : 'disabled'}>Undo the last move</button>
             <button class="sb-action" data-act="again" ${history.length ? '' : 'disabled'}>Start over</button>
             <button class="sb-action" data-act="next">Skip this castle</button>`}
      </div>` : '<p class="sb-body">No castles found.</p>'}
      <div class="section">
        <h3>All castles <span class="muted small">${CASTLES.length}</span></h3>
        <div class="sb-list">${learningOrder().map(x => `<div class="sb-item castle-row${x === c ? ' on' : ''}" data-castle="${x.id}" role="button" tabindex="0">
          <span class="grow"><span class="title">${esc(x.name)}</span><span class="desc">${x.par ? `${x.par} moves · ` : ''}☗ ${statusFor(x, 'sente')} · ☖ ${statusFor(x, 'gote')}</span></span>
        </div>`).join('')}</div>
        <p class="muted small">Castle diagrams from the lishogi study <a href="https://lishogi.org/study/x2I2HtA5" target="_blank" rel="noopener">Shogi Castles</a>.</p>
      </div>`;
  }

  panel.addEventListener('click', e => {
    const t = e.target as HTMLElement;
    const s = t.closest<HTMLElement>('[data-side]')?.dataset.side as Side | undefined;
    // Switching sides keeps the same castle, so it can be practiced mirrored.
    if (s) { e.preventDefault(); if (s !== side) { side = s; load(castle); } return; }
    const pick = t.closest<HTMLElement>('[data-castle]')?.dataset.castle;
    if (pick) return load(castleById(pick));
    const act = t.closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'hint') { hint = true; toast('Faint pieces show where the rest of the castle goes'); return render(); }
    if (act === 'undo' && history.length) { pos = history.pop()!; usis.pop(); return render(); }
    if (act === 'again') { reset(); return render(); }
    if (act === 'next') {
      if (castle && !solved && !graded && usis.length) {
        cards[cardKey(castle, side)] = grade(cardFor(cards, castle, side), false);
        app.persist();
      }
      const order = learningOrder();
      const n = nextCastle(cards, side);
      return load(n && n !== castle ? n : order[(order.indexOf(castle!) + 1) % order.length]);
    }
  });
  panel.addEventListener('keydown', e => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-castle]');
    if (row && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); load(castleById(row.dataset.castle!)); }
  });

  queueMicrotask(render);
  return { el, destroy() { board.destroy(); } };
}
