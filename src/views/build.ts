import { lineParam, sideMark, sideName, type App, type View } from '../app';
import { Board, type Arrow, type Side } from '../board';
import { mistakeBadge, mistakeWhy } from '../mistakes';
import { DBS, dbAvailable, dbMovesAt, loadAllDbs, type DbId } from '../databases';
import { movesAt, type ExplorerMove } from '../explorer';
import { bookIndex, openingStrip } from '../library';
import { engine, verdict } from '../engine';
import { EnginePanel } from '../enginePanel';
import { addMove, edgesAt, isMine, removeMove, setNote, subtreeSize, type Edge } from '../repertoire';
import { checkMove, myMoves } from '../review';
import { moveLabel, posKey, replay, type Pos } from '../shogi';
import { describeDue } from '../srs';
import { esc, icon, plural, toast } from '../ui';

/** Thinking time per position during an engine review, in milliseconds. */
const REVIEW_MOVETIME = 700;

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
  loadAllDbs().then(() => { if (el.isConnected) render(); });
  let bestUsi: string | undefined;
  let lastEngineKey: string | undefined;
  let reviewing = false;
  let reviewProgress = '';
  const enginePanel = new EnginePanel({
    app,
    onPlay: usi => playMove(usi),
    onBest: usi => { bestUsi = usi; board.setArrows(arrows()); },
  });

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
    const best = bestUsi && !mine.some(m => m.usi === bestUsi) ? [{ usi: bestUsi, brush: 'alternative0' as const }] : [];
    return [...book, ...best, ...mine];
  }

  function checkBadge(e: Edge): string {
    if (!e.check) return '';
    const v = verdict(e.check.loss);
    if (v === 'good') return '<span class="badge good" title="The engine agrees with this move">Engine OK</span>';
    const p = pos();
    const name = { inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder' }[v];
    return `<span class="badge ${v}" title="Loses about ${e.check.loss} centipawns. Engine prefers ${esc(moveLabel(p, e.check.best, notation()))}">${name} · engine: ${esc(moveLabel(p, e.check.best, notation()))}</span>`;
  }

  async function runReview() {
    const todo = myMoves(rep, side);
    if (!todo.length) return;
    reviewing = true;
    let flagged = 0;
    for (let i = 0; i < todo.length && reviewing; i++) {
      reviewProgress = `Checking move ${i + 1} of ${todo.length}...`;
      updateReviewBox();
      const t = todo[i];
      try {
        const check = await checkMove(t.path, t.usi, REVIEW_MOVETIME);
        const edge = edgesAt(rep, t.pos).find(e => e.usi === t.usi);
        if (check && edge) {
          edge.check = check;
          if (verdict(check.loss) !== 'good') flagged++;
          app.persist();
        }
      } catch {
        reviewProgress = engine.error || 'The engine stopped.';
        break;
      }
    }
    const finished = reviewing;
    reviewing = false;
    reviewProgress = finished ? `Done. ${flagged ? `${plural(flagged, 'move')} flagged.` : 'No problems found.'}` : 'Stopped.';
    render();
  }

  function updateReviewBox() {
    const box = panel.querySelector('.review-status');
    if (box) box.textContent = reviewProgress;
  }

  function reviewSection(): string {
    const count = myMoves(rep, side).length;
    if (!count) return '';
    const flaggedRows = myMoves(rep, side)
      .map(t => ({ t, e: edgesAt(rep, t.pos).find(e => e.usi === t.usi)! }))
      .filter(({ e }) => e.check && verdict(e.check.loss) !== 'good')
      .sort((a, b) => b.e.check!.loss - a.e.check!.loss)
      .slice(0, 8)
      .map(({ t, e }) => `<a class="row link" href="#/build/${side}${lineParam(t.path)}">
        <span class="move">${esc(moveLabel(t.pos, t.usi, notation()))}</span>
        <span class="meta">${verdict(e.check!.loss)} · engine prefers ${esc(moveLabel(t.pos, e.check!.best, notation()))} · after ${plural(t.path.length, 'move')}</span>
      </a>`).join('');
    const seconds = Math.ceil((count * REVIEW_MOVETIME * 2) / 1000);
    return `<div class="section">
      <h3>Engine review</h3>
      <p class="muted small">Checks each of your ${plural(count, 'move')} against the engine and flags the ones that lose ground. Takes up to ${seconds < 90 ? `${seconds} seconds` : `${Math.ceil(seconds / 60)} minutes`}.</p>
      <div class="controls">
        ${reviewing
          ? '<button class="btn small ghost" data-act="stop-review">Stop</button>'
          : `<button class="btn small" data-act="review">Check my ${sideName(side)} moves</button>`}
        <span class="review-status muted small">${esc(reviewProgress)}</span>
      </div>
      ${flaggedRows}
    </div>`;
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
        <span class="move">${esc(moveLabel(p, e.usi, notation()))}${mistakeBadge(p, e.usi)}</span>
        <span class="meta">${below ? plural(below, 'move') + ' after' : 'End of line'}${e.srs ? ` · ${describeDue(e.srs)}` : ''} ${share(e.usi)} ${checkBadge(e)}</span>
        ${e.note ? `<span class="note-snip">${esc(e.note)}</span>` : ''}
        <button class="icon-btn danger" data-del="${e.usi}" title="Delete this move and everything after it" aria-label="Delete">${icon('trash')}</button>
      </div>`;
    }).join('');

    const cols = (['pro', 'engine', 'lishogi', 'club', 'amateur'] as DbId[]).filter(dbAvailable).map(id => ({ id, moves: dbMovesAt(id, p) }));
    const nAt = (list: ExplorerMove[], usi: string) => list.find(m => m.usi === usi)?.n ?? 0;
    const dbUsis = [...new Set(cols.flatMap(c => c.moves.slice(0, 6).map(m => m.usi)))]
      .sort((a, b) => { for (const c of cols) { const d = nAt(c.moves, b) - nAt(c.moves, a); if (d) return d; } return 0; });
    const dbCell = (list: ExplorerMove[], usi: string) => {
      const m = list.find(x => x.usi === usi);
      return m ? `<span class="db-cell" title="${plural(m.n, 'game')}">${Math.round(m.share * 100)}%</span>` : '<span class="db-cell muted">-</span>';
    };
    const grid = `grid-template-columns: 1fr ${cols.map(() => (cols.length > 3 ? '50px' : '64px')).join(' ')} 30px`;
    const dbRows = dbUsis.map(usi => {
      const inRep = edges.some(e => e.usi === usi);
      return `<div class="row db-row" style="${grid}" data-usi="${usi}" role="button" tabindex="0">
        <span class="move">${esc(moveLabel(p, usi, notation()))}${mistakeBadge(p, usi)}${inRep ? ' <span class="badge good">In repertoire</span>' : ''}</span>
        ${cols.map(c => dbCell(c.moves, usi)).join('')}
        ${inRep ? '<span class="icon-spacer"></span>' : `<button class="icon-btn" data-add="${usi}" title="Add to repertoire" aria-label="Add">${icon('plus')}</button>`}
      </div>`;
    }).join('');
    const dbSection = dbRows ? `<div class="section">
        <h3>Common replies <a class="small" href="#/explorer${lineParam(line.slice(0, ply))}${ply ? '&' : '?'}db=pro">Explore</a></h3>
        <div class="row db-head muted small" style="${grid}"><span class="move">Move</span>${cols.map(c => `<span class="db-cell" title="${plural(c.moves.reduce((t, m) => t + m.n, 0), 'game')} here">${DBS[c.id].short}</span>`).join('')}<span class="icon-spacer"></span></div>
        ${dbRows}
      </div>` : '';

    const bookRows = book.slice(0, 8).map(b => `<div class="row book" data-usi="${b.usi}" role="button" tabindex="0">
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
      ${openingStrip(line.slice(0, ply))}
      <div class="crumbs">${crumbs || '<span class="muted">Starting position</span>'}</div>
      ${ply ? mistakeWhy(positions[ply - 1], line[ply - 1], notation(), { playButton: true }) : ''}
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
      <div class="engine-slot"></div>
      ${dbSection}
      ${book.length ? `<div class="section"><h3>Book moves</h3>${bookRows}</div>` : ''}
      ${fromGames.length ? `<div class="section"><h3>From your games <span class="muted">${plural(playedTotal, 'game')}</span></h3>${fromGames.map(m => `<div class="row book" data-usi="${m.usi}" role="button" tabindex="0">
        <span class="move">${esc(moveLabel(p, m.usi, notation()))}</span>
        <span class="meta">${plural(m.n, 'game')} · ${Math.round(m.share * 100)}%</span>
        <button class="icon-btn" data-add="${m.usi}" title="Add to repertoire" aria-label="Add">${icon('plus')}</button>
      </div>`).join('')}</div>` : ''}
      ${lastEdge ? `<div class="section">
        <h3>Note on ${sideMark(positions[ply - 1].turn)}${esc(moveLabel(positions[ply - 1], line[ply - 1], notation()))}</h3>
        <textarea class="note" rows="3" placeholder="Plans, ideas or reminders for this move">${esc(lastEdge.note ?? '')}</textarea>
      </div>` : ''}
      ${reviewSection()}`;

    panel.querySelector('.engine-slot')!.replaceWith(enginePanel.el);
    const key = line.slice(0, ply).join(',');
    if (!reviewing && key !== lastEngineKey) {
      lastEngineKey = key;
      enginePanel.setPosition(line.slice(0, ply), p);
    }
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
    const act = t.closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'review' && !reviewing) {
      engine.stop();
      lastEngineKey = undefined;
      runReview().then(() => render());
      render();
      return;
    }
    if (act === 'stop-review') { reviewing = false; engine.stop(); return; }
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
    const pl = t.closest<HTMLElement>('[data-play]');
    if (pl) { playMove(pl.dataset.play!); return; }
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
      reviewing = false;
      document.removeEventListener('keydown', onKey);
      enginePanel.destroy();
      board.destroy();
    },
  };
}
