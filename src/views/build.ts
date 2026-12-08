import { lineParam, sideMark, sideName, type App, type View } from '../app';
import { Board, type Arrow, type Side } from '../board';
import { movesAt } from '../explorer';
import { bookIndex } from '../library';
import { addMove, edgesAt, isMine, removeMove, setNote, subtreeSize } from '../repertoire';
import { moveLabel, posKey, replay, type Pos } from '../shogi';
import { describeDue } from '../srs';
import { esc, icon, plural, toast } from '../ui';

export function buildView(app: App, side: Side, initialLine: string[]): View {
  const el = document.createElement('div');
  el.className = 'layout';
  let line = initialLine;
  let positions = replay(line);
  line = line.slice(0, positions.length - 1);
  let ply = line.length;
  let orientation: Side = side;
  const rep = app.store[side];
  const notation = () => app.store.settings.notation;

  const board = new Board({ onMove: usi => playMove(usi) });
  const boardCol = document.createElement('section');
  boardCol.className = 'board-col';
  boardCol.appendChild(board.el);
  const panel = document.createElement('aside');
  panel.className = 'panel';
  el.append(boardCol, panel);

  const pos = (): Pos => positions[ply];

  function playMove(usi: string) {
    const current = pos();
    if (addMove(rep, side, current, usi)) {
      app.persist();
      toast(`Added ${moveLabel(current, usi, notation())}`);
    }
    if (line[ply] !== usi) {
      line = [...line.slice(0, ply), usi];
      positions = replay(line);
    }
    ply++;
    render();
  }

  function goTo(n: number) {
    ply = Math.max(0, Math.min(n, line.length));
    render();
  }

  function forward() {
    if (ply < line.length) return goTo(ply + 1);
    const first = edgesAt(rep, pos())[0];
    if (first) playMove(first.usi);
  }

  function syncUrl() {
    const hash = `#/build/${side}${lineParam(line.slice(0, ply))}`;
    history.replaceState(null, '', hash);
  }

  function arrows(): Arrow[] {
    if (!app.store.settings.showArrows) return [];
    const mine = edgesAt(rep, pos()).map(e => ({ usi: e.usi, brush: 'primary' as const }));
    const book = (bookIndex().get(posKey(pos())) ?? [])
      .filter(b => !mine.some(m => m.usi === b.usi))
      .map(b => ({ usi: b.usi, brush: 'alternative1' as const }));
    return [...book, ...mine];
  }

  function render() {
    const p = pos();
    board.set(p, { orientation, interactive: true, lastUsi: line[ply - 1], arrows: arrows() });
    syncUrl();

    const mine = isMine(side, p);
    const edges = edgesAt(rep, p);
    const book = (bookIndex().get(posKey(p)) ?? []).filter(b => !edges.some(e => e.usi === b.usi));
    const played = movesAt(p);
    const playedTotal = played.reduce((t, m) => t + m.n, 0);
    const share = (usi: string) => {
      const m = played.find(x => x.usi === usi);
      return m ? `<span class="games">${Math.round(m.share * 100)}% · ${m.n}</span>` : '';
    };
    const playedCount = (usi: string) => played.find(m => m.usi === usi)?.n ?? 0;
    book.sort((a, b) => playedCount(b.usi) - playedCount(a.usi));
    const fromGames = played.filter(m => !edges.some(e => e.usi === m.usi) && !book.some(b => b.usi === m.usi)).slice(0, 6);
    const lastEdge = ply > 0 ? edgesAt(rep, positions[ply - 1]).find(e => e.usi === line[ply - 1]) : undefined;

    const crumbs = line.map((usi, i) => {
      const mark = positions[i].turn === 'sente' ? '☗' : '☖';
      return `<button class="crumb${i === ply - 1 ? ' on' : ''}${i >= ply ? ' ahead' : ''}" data-ply="${i + 1}"><span class="num">${i + 1}</span>${mark}${esc(moveLabel(positions[i], usi, notation()))}</button>`;
    }).join('');

    const rows = edges.map(e => {
      const next = replay([e.usi], p)[1];
      const below = next ? subtreeSize(rep, next) : 0;
      return `<div class="row" data-usi="${e.usi}" role="button" tabindex="0">
        <span class="move">${esc(moveLabel(p, e.usi, notation()))}</span>
        <span class="meta">${below ? plural(below, 'move') + ' after' : 'End of line'}${e.srs ? ` · ${describeDue(e.srs)}` : ''} ${share(e.usi)}</span>
        ${e.note ? `<span class="note-snip">${esc(e.note)}</span>` : ''}
        <button class="icon-btn danger" data-del="${e.usi}" title="Delete this move and everything after it" aria-label="Delete">${icon('trash')}</button>
      </div>`;
    }).join('');

    const bookRows = book.map(b => `<div class="row book" data-usi="${b.usi}" role="button" tabindex="0">
        <span class="move">${esc(moveLabel(p, b.usi, notation()))}</span>
        <span class="meta" title="${esc(b.openings.map(o => o.name).join(', '))}">${esc(b.openings.slice(0, 2).map(o => o.name).join(', '))}${b.openings.length > 2 ? ` +${b.openings.length - 2} more` : ''} ${share(b.usi)}</span>
        <button class="icon-btn" data-add="${b.usi}" title="Add to repertoire" aria-label="Add">${icon('plus')}</button>
      </div>`).join('');

    const heading = mine ? `Your move as ${sideName(side)}` : `${sideName(side === 'sente' ? 'gote' : 'sente')}'s replies`;
    const empty = mine
      ? 'Play your move on the board to add it to your repertoire.'
      : 'Play the replies you expect on the board, then add your answer to each one.';

    panel.innerHTML = `
      <div class="panel-head">
        <div class="seg" role="tablist">
          <a href="#/build/sente" class="${side === 'sente' ? 'on' : ''}">☗ Sente</a>
          <a href="#/build/gote" class="${side === 'gote' ? 'on' : ''}">☖ Gote</a>
        </div>
        <a class="btn small ghost" href="#/train/${side}">Train ${sideName(side)}</a>
      </div>
      <div class="crumbs">${crumbs || '<span class="muted">Starting position</span>'}</div>
      <div class="controls">
        <button class="icon-btn" data-nav="first" title="Start position" aria-label="Start position">${icon('first')}</button>
        <button class="icon-btn" data-nav="back" title="Back (Left arrow)" aria-label="Back">${icon('back')}</button>
        <button class="icon-btn" data-nav="forward" title="Forward (Right arrow)" aria-label="Forward">${icon('forward')}</button>
        <button class="icon-btn" data-nav="flip" title="Flip board" aria-label="Flip board">${icon('flip')}</button>
      </div>
      <div class="section">
        <h3><span class="turn-dot ${mine ? 'mine' : 'theirs'}"></span>${heading}</h3>
        ${rows || `<p class="muted">${empty}</p>`}
      </div>
      ${book.length ? `<div class="section"><h3>Book moves</h3>${bookRows}</div>` : ''}
      ${fromGames.length ? `<div class="section"><h3>From your games <span class="muted">${plural(playedTotal, 'game')}</span></h3>${fromGames.map(m => `<div class="row book" data-usi="${m.usi}" role="button" tabindex="0">
        <span class="move">${esc(moveLabel(p, m.usi, notation()))}</span>
        <span class="meta">${plural(m.n, 'game')} · ${Math.round(m.share * 100)}%</span>
        <button class="icon-btn" data-add="${m.usi}" title="Add to repertoire" aria-label="Add">${icon('plus')}</button>
      </div>`).join('')}</div>` : ''}
      ${lastEdge ? `<div class="section">
        <h3>Note on ${sideMark(positions[ply - 1].turn)}${esc(moveLabel(positions[ply - 1], line[ply - 1], notation()))}</h3>
        <textarea class="note" rows="3" placeholder="Plans, ideas or reminders for this move">${esc(lastEdge.note ?? '')}</textarea>
      </div>` : ''}`;
  }

  panel.addEventListener('click', e => {
    const t = e.target as HTMLElement;
    const del = t.closest<HTMLElement>('[data-del]');
    if (del) {
      const usi = del.dataset.del!;
      const label = moveLabel(pos(), usi, notation());
      if (!confirm(`Delete ${label} and every move after it?`)) return;
      removeMove(rep, pos(), usi);
      app.persist();
      if (line[ply] === usi) line = line.slice(0, ply);
      positions = replay(line);
      render();
      return;
    }
    const add = t.closest<HTMLElement>('[data-add]');
    if (add) return playMove(add.dataset.add!);
    const crumb = t.closest<HTMLElement>('[data-ply]');
    if (crumb) return goTo(Number(crumb.dataset.ply));
    const nav = t.closest<HTMLElement>('[data-nav]');
    if (nav) {
      const n = nav.dataset.nav;
      if (n === 'first') goTo(0);
      else if (n === 'back') goTo(ply - 1);
      else if (n === 'forward') forward();
      else if (n === 'flip') { orientation = orientation === 'sente' ? 'gote' : 'sente'; render(); }
      return;
    }
    const row = t.closest<HTMLElement>('.row[data-usi]');
    if (row) playMove(row.dataset.usi!);
  });

  panel.addEventListener('keydown', e => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('.row[data-usi]');
    if (row && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); playMove(row.dataset.usi!); }
  });

  panel.addEventListener('input', e => {
    const t = e.target as HTMLElement;
    if (t.matches('textarea.note') && ply > 0) {
      setNote(rep, positions[ply - 1], line[ply - 1], (t as HTMLTextAreaElement).value);
      app.persist();
    }
  });

  const onKey = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('textarea, input')) return;
    if (e.key === 'ArrowLeft') goTo(ply - 1);
    else if (e.key === 'ArrowRight') forward();
  };
  document.addEventListener('keydown', onKey);

  queueMicrotask(render);
  return {
    el,
    destroy() {
      document.removeEventListener('keydown', onKey);
      board.destroy();
    },
  };
}
