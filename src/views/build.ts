import { lineParam, sideMark, sideName, type App, type View } from '../app';
import { Board, type Arrow, type Side } from '../board';
import { mistakeWhy } from '../mistakes';
import { DBS, dbAvailable, dbMovesAt, loadAllDbs, type DbId } from '../databases';
import { movesAt } from '../explorer';
import { currentOpening } from '../library';
import { engine, verdict, type Analysis } from '../engine';
import { bookRows, moveTable, orderRows, sourceMoves, type Source, type TableRow } from '../moveTable';
import { EnginePanel } from '../enginePanel';
import { addMove, edgesAt, isMine, removeMove, setNote, stats } from '../repertoire';
import { checkMove, myMoves } from '../review';
import { moveLabel, replay, type Pos } from '../shogi';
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
  const controls = document.createElement('div');
  controls.className = 'board-controls';
  boardCol.appendChild(controls);
  const panel = document.createElement('div');
  panel.className = 'panel';
  el.append(boardCol, panel);
  let analysis: Analysis | undefined;
  let showAll = false;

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
    onAnalysis: a => { analysis = a; if (a) scheduleTable(); },
  });
  let tableTimer: number | undefined;
  /** Engine updates arrive often: redraw at most a few times a second. */
  function scheduleTable() {
    if (tableTimer) return;
    tableTimer = window.setTimeout(() => { tableTimer = undefined; if (el.isConnected && !panel.contains(document.activeElement as Node)) render(); }, 500);
  }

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
    showAll = false;
    render();
  }

  function goTo(n: number) {
    ply = Math.max(0, Math.min(n, line.length));
    showAll = false;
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
    const best = bestUsi && !mine.some(m => m.usi === bestUsi) ? [{ usi: bestUsi, brush: 'alternative0' as const }] : [];
    return [...best, ...mine];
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

  /** Which database counts as "how often": pros for your own moves, players near your rating for the opponent's. */
  function sources(p: Pos): { mine: Source; theirs: Source } {
    const has = (id: DbId) => dbAvailable(id) && dbMovesAt(id, p).length > 0;
    const peer: Source = app.store.settings.rating < 1500 && has('club') ? 'club' : has('lishogi') ? 'lishogi' : has('pro') ? 'pro' : 'engine';
    const own: Source = has('pro') ? 'pro' : has('lishogi') ? 'lishogi' : 'engine';
    return { mine: own, theirs: peer };
  }

  function freqLabel(source: Source, mine: boolean): string {
    if (source === 'pro') return 'Pros';
    if (source === 'club' || source === 'lishogi') return mine ? 'Lishogi' : 'Peers';
    return source === 'mine' ? 'Yours' : DBS[source].short;
  }

  function render() {
    const p = pos();
    board.set(p, { orientation, interactive: true, lastUsi: line[ply - 1], arrows: arrows() });
    syncUrl();
    renderControls();

    const mine = isMine(side, p);
    const edges = edgesAt(rep, p);
    const src = sources(p);
    const source = mine ? src.mine : src.theirs;
    const freq = sourceMoves(source, p);
    const candidates: TableRow[] = [
      ...edges.map(e => ({ usi: e.usi, saved: true })),
      ...freq.slice(0, 12).map(m => ({ usi: m.usi })),
      ...bookRows(p),
      ...movesAt(p).slice(0, 6).map(m => ({ usi: m.usi })),
    ];
    let rows = orderRows(candidates, freq);
    if (!mine) {
      rows = rows.map(r => {
        const next = replay([r.usi], p)[1];
        const answer = next ? edgesAt(rep, next)[0] : undefined;
        return answer
          ? { ...r, status: { text: `Your answer: ${moveLabel(next!, answer.usi, notation())}`, kind: 'ok' as const } }
          : { ...r, status: { text: 'Needs a response', kind: 'need' as const } };
      });
    }
    const last = ply ? `${ply}. ${sideMark(positions[ply - 1].turn)}${moveLabel(positions[ply - 1], line[ply - 1], notation())}` : '';
    const title = mine
      ? ply ? `Choose a response to ${last}` : 'Choose your first move'
      : ply ? `Responses to ${last}` : `${sideName(p.turn)}'s first moves`;
    const sub = mine
      ? 'Select from the list or play it on the board.'
      : 'The moves your opponents play here, most common first. Add your answer to each one.';
    const name = currentOpening(line.slice(0, ply));
    const lastEdge = ply > 0 ? edgesAt(rep, positions[ply - 1]).find(e => e.usi === line[ply - 1]) : undefined;
    const movesLine = line.map((usi, i) =>
      `<button class="${i === ply - 1 ? 'on' : ''}" data-ply="${i + 1}" style="${i >= ply ? 'opacity:.5' : ''}"><span class="num">${i + 1}.</span>${sideMark(positions[i].turn)}${esc(moveLabel(positions[i], usi, notation()))}</button>`).join('');

    panel.innerHTML = `
      <div class="sb-top">
        <div class="sb-meta" style="justify-content:space-between">
          <div class="side-switch"><a href="#/build/sente" class="${side === 'sente' ? 'on' : ''}">☗ Sente</a><a href="#/build/gote" class="${side === 'gote' ? 'on' : ''}">☖ Gote</a></div>
          ${name ? `<span class="opening-name">${esc(name.name)}${name.japanese ? `<span class="jp">${esc(name.japanese)}</span>` : ''}</span>` : ''}
        </div>
        <h1 style="margin-top:18px">${esc(title)}</h1>
        <p>${sub}</p>
      </div>
      ${movesLine ? `<div class="moves-line">${movesLine}</div>` : ''}
      ${ply ? mistakeWhy(positions[ply - 1], line[ply - 1], notation(), { playButton: true }) : ''}
      ${p.isEnd() ? '<p class="sb-body muted">The game is over in this position.</p>' : moveTable({
        pos: p, line: line.slice(0, ply), rows, source,
        freqLabel: freqLabel(source, mine),
        analysis, evals: app.store.settings.evals && engine.supported(), notation: notation(), showAll,
        title: mine ? 'Potential moves' : 'Opponent moves',
      })}
      ${lastEdge ? `<div class="section">
        <h3>Note on ${sideMark(positions[ply - 1].turn)}${esc(moveLabel(positions[ply - 1], line[ply - 1], notation()))}</h3>
        <textarea class="note" rows="2" placeholder="Plans, ideas or reminders for this move">${esc(lastEdge.note ?? '')}</textarea>
      </div>` : ''}
      <div class="engine-slot"></div>
      <div class="sb-actions">
        ${stats(rep, side).myMoves ? `<a class="sb-action" href="#/train/${side}">Practice your ${sideName(side)} moves<span>${icon('forward')}</span></a>` : ''}
        <a class="sb-action" href="#/explorer${lineParam(line.slice(0, ply))}${ply ? '&' : '?'}db=${source}">Open in the explorer<span>${icon('forward')}</span></a>
        ${lastEdge ? `<button class="sb-action danger" data-del-last>Delete ${esc(moveLabel(positions[ply - 1], line[ply - 1], notation()))} and the moves after it</button>` : ''}
      </div>
      ${reviewSection()}`;

    panel.querySelector('.engine-slot')!.replaceWith(enginePanel.el);
    const key = line.slice(0, ply).join(',');
    if (!reviewing && key !== lastEngineKey) {
      lastEngineKey = key;
      analysis = undefined;
      enginePanel.setPosition(line.slice(0, ply), p);
    }
  }

  function renderControls() {
    controls.innerHTML = `
      <button data-nav="first" title="Start position" aria-label="Start position" ${ply ? '' : 'disabled'}>${icon('first')}</button>
      <button data-nav="back" title="Back (Left arrow)" aria-label="Back" ${ply ? '' : 'disabled'}>${icon('back')}</button>
      <button data-nav="forward" title="Forward (Right arrow)" aria-label="Forward">${icon('forward')}</button>
      <button data-nav="flip" title="Flip board" aria-label="Flip board">${icon('flip')}</button>`;
  }

  el.addEventListener('click', e => {
    const t = e.target as HTMLElement;
    if (t.closest('.sg-board, .hand')) return;
    if (t.closest('[data-show-more]')) { showAll = !showAll; render(); return; }
    if (t.closest('[data-del-last]') && ply > 0) {
      const at = positions[ply - 1];
      const usi = line[ply - 1];
      if (!confirm(`Delete ${moveLabel(at, usi, notation())} and every move after it?`)) return;
      removeMove(rep, at, usi);
      app.persist();
      line = line.slice(0, ply - 1);
      positions = replay(line);
      ply = line.length;
      render();
      return;
    }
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
    const row = t.closest<HTMLElement>('.mt-row[data-usi], .row[data-usi]');
    if (row) playMove(row.dataset.usi!);
  });

  panel.addEventListener('keydown', e => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('.mt-row[data-usi], .row[data-usi]');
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
      clearTimeout(tableTimer);
      enginePanel.destroy();
      board.destroy();
    },
  };
}
