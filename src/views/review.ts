import { lineParam, sideMark, sideName, type App, type View } from '../app';
import type { Side } from '../board';
import { engine, verdict, type Verdict } from '../engine';
import { saveExplorer, setGameSide, storedGames, type StoredGame } from '../explorer';
import { mySide, outcome, reviewGame, type GameReview } from '../gameReview';
import { openingNameAt } from '../library';
import { addLine, edgesAt, gradeMove } from '../repertoire';
import { syncLishogi } from '../lishogiSync';
import { checkMove } from '../review';
import { moveLabel, replay } from '../shogi';
import { esc, plural, toast } from '../ui';

const PAGE = 30;
const MAX_PLY = 30;
const MOVETIME = 800;

interface Finding {
  ply: number;
  played: string;
  best: string;
  loss: number;
  v: Verdict;
}

/** Engine results per game, kept while the app is open. */
const found = new Map<number, { finding?: Finding; checkedTo: number; note?: string }>();

const VERDICT_NAME: Record<Verdict, string> = { good: 'Good', inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder' };

export function reviewView(app: App): View {
  const el = document.createElement('div');
  el.className = 'page';
  let shown = PAGE;
  let onlyIssues = false;
  let busy: number | undefined;
  let progress = '';
  let syncing = false;
  let syncNote = '';
  let typedUser: string | undefined;
  const notation = () => app.store.settings.notation;

  const label = (path: string[], usi: string) => {
    const p = replay(path).at(-1)!;
    return `${sideMark(p.turn)}${esc(moveLabel(p, usi, notation()))}`;
  };
  const moveNo = (ply: number) => `move ${ply + 1}`;
  const buildLink = (side: Side, line: string[]) => `#/build/${side}${lineParam(line)}`;

  function message(g: StoredGame, r: GameReview): string {
    const n = moveNo(r.ply);
    switch (r.kind) {
      case 'deviated':
        return `<span class="badge mistake">Left your repertoire</span> At ${n} you played ${label(r.path, r.played!)}. Your repertoire has ${label(r.path, r.expected!)}.`;
      case 'new-reply':
        return `<span class="badge inaccuracy">New reply</span> At ${n} your opponent played ${label(r.path, r.played!)}, which your repertoire does not cover.`;
      case 'end-of-prep':
        return `<span class="badge">End of your prep</span> Your repertoire stops at ${n}. You played ${label(r.path, r.played!)}.`;
      case 'followed':
        return `<span class="badge good">Followed your repertoire</span> All ${plural(g.moves.length, 'counted move')} matched.`;
      case 'no-rep':
        return `<span class="badge">No repertoire yet</span> Your ${sideName(r.side)} repertoire is empty.`;
    }
  }

  function actions(g: StoredGame, r: GameReview): string {
    const b: string[] = [];
    if (r.kind === 'deviated') {
      b.push(`<a class="btn small ghost" href="${buildLink(r.side, r.path)}">Open in builder</a>`);
      b.push(`<button class="btn small" data-act="requeue" data-h="${g.h}">Practice this move again</button>`);
    }
    if (r.kind === 'new-reply') {
      b.push(`<button class="btn small" data-act="prepare" data-h="${g.h}">Prepare a reply</button>`);
    }
    if (r.kind === 'end-of-prep') {
      b.push(`<button class="btn small ghost" data-act="add-played" data-h="${g.h}">Add ${label(r.path, r.played!)} to repertoire</button>`);
    }
    if (r.kind !== 'followed') {
      b.push(`<button class="btn small ghost" data-act="mistakes" data-h="${g.h}" ${busy !== undefined ? 'disabled' : ''}>Find opening mistakes</button>`);
    }
    return b.join('');
  }

  function findingHtml(g: StoredGame, side: Side): string {
    const f = found.get(g.h);
    if (busy === g.h) return `<p class="small muted review-progress">${esc(progress || 'Starting the engine...')}</p>`;
    if (!f) return '';
    if (f.note) return `<p class="small bad">${esc(f.note)}</p>`;
    if (!f.finding) return `<p class="small"><span class="badge good">No mistakes</span> The engine found no mistakes in your moves up to move ${f.checkedTo}.</p>`;
    const x = f.finding;
    const path = g.moves.slice(0, x.ply);
    const inRep = edgesAt(app.store[side], replay(path).at(-1)!).some(e => e.usi === x.best);
    return `<p class="small"><span class="badge ${x.v}">${VERDICT_NAME[x.v]}</span> At ${moveNo(x.ply)} you played ${label(path, x.played)}, which loses about ${x.loss} centipawns. The engine prefers ${label(path, x.best)}.</p>
      <div class="controls">
        ${inRep ? '<span class="badge good">Correction is in your repertoire</span>' : `<button class="btn small" data-act="correct" data-h="${g.h}">Correct it: add ${label(path, x.best)} to repertoire</button>`}
        <a class="btn small ghost" href="${buildLink(side, [...path, x.best])}">See it in the builder</a>
      </div>`;
  }

  function render() {
    const games = storedGames();
    const names = app.store.settings.playerNames;
    const rows = games.map(g => {
      const side = mySide(g, names);
      return { g, side, r: side ? reviewGame(app.store, g, side) : undefined };
    });
    const issues = rows.filter(x => !x.side || (x.r && x.r.kind !== 'followed'));
    const list = (onlyIssues ? issues : rows).slice(0, shown);
    const count = (k: GameReview['kind']) => rows.filter(x => x.r?.kind === k).length;
    const unknown = rows.filter(x => !x.side).length;

    el.innerHTML = `
      <section class="hero slim">
        <div>
          <h1>Game review</h1>
          <p class="muted">Each imported game is checked against your repertoire: where you left your preparation, where your opponent surprised you, and which opening moves the engine would correct.</p>
        </div>
      </section>
      <div class="card">
        <label class="small" for="li-user">Import your games from <a href="https://lishogi.org" target="_blank" rel="noopener">lishogi.org</a>. The first import reads your last ${500} games; after that, only new ones.</label>
        <div class="controls"><input id="li-user" class="input" value="${esc(typedUser ?? app.store.settings.lishogiUser)}" placeholder="lishogi username" autocomplete="off" spellcheck="false"><button class="btn small" data-act="lishogi" ${syncing ? 'disabled' : ''}>${syncing ? 'Importing...' : app.store.settings.lishogiUser ? 'Get new games' : 'Import games'}</button></div>
        ${syncNote ? `<p class="small muted" id="li-note">${esc(syncNote)}</p>` : app.store.settings.lishogiSynced ? `<p class="small muted">Last imported ${new Date(app.store.settings.lishogiSynced).toLocaleString()}.</p>` : ''}
      </div>
      ${!games.length ? `<div class="card"><p>No games yet. Import them from lishogi above, or <a href="#/explorer?db=mine">import your KIF or CSA games</a> in the Explorer under My games.</p><p class="muted small">Games imported before this update were counted for statistics only. Import them again to review them.</p></div>` : `
      <div class="card">
        <label class="small" for="names">Your name in game records (separate several with commas). Shogibook uses it to tell which side you played.</label>
        <div class="controls"><input id="names" class="input" value="${esc(names)}" placeholder="for example: yourname, yourname2"><button class="btn small" data-act="names">Save</button></div>
      </div>
      <section class="stat-row review-stats">
        <div class="stat"><span class="num">${games.length}</span><span class="label">games</span></div>
        <div class="stat"><span class="num">${count('deviated')}</span><span class="label">left your repertoire</span></div>
        <div class="stat"><span class="num">${count('new-reply')}</span><span class="label">new replies</span></div>
        <div class="stat"><span class="num">${count('end-of-prep')}</span><span class="label">past your prep</span></div>
        ${unknown ? `<div class="stat"><span class="num">${unknown}</span><span class="label">side unknown</span></div>` : ''}
      </section>
      <div class="controls">
        <div class="seg"><a href="#" data-filter="all" class="${onlyIssues ? '' : 'on'}">All games</a><a href="#" data-filter="issues" class="${onlyIssues ? 'on' : ''}">Needs attention · ${issues.length}</a></div>
      </div>
      <section class="review-list">
        ${list.map(({ g, side, r }) => {
          const res = side ? outcome(g, side) : undefined;
          const name = openingNameAt(g.moves.slice(0, 24))?.name;
          return `<div class="card review-row">
            <div class="review-head">
              <span class="muted small">${esc(g.date ?? '')}</span>
              <strong>☗ ${esc(g.sente ?? 'Sente')} vs ☖ ${esc(g.gote ?? 'Gote')}</strong>
              ${name ? `<span class="muted small">${esc(name)}</span>` : ''}
              ${res ? `<span class="badge ${res === 'win' ? 'good' : res === 'loss' ? 'blunder' : ''}">${res === 'win' ? 'Won' : res === 'loss' ? 'Lost' : 'Draw'}</span>` : ''}
              ${side ? `<span class="muted small">You: ${sideMark(side)}${sideName(side)} <a href="#" data-act="unset-me" data-h="${g.h}">change</a></span>` : ''}
            </div>
            ${!side || !r
              ? `<p class="small">Which side did you play? <button class="btn small ghost" data-me="sente" data-h="${g.h}">☗ Sente</button> <button class="btn small ghost" data-me="gote" data-h="${g.h}">☖ Gote</button></p>`
              : `<p class="small">${message(g, r)}</p><div class="controls">${actions(g, r)}</div>${findingHtml(g, side)}`}
          </div>`;
        }).join('')}
      </section>
      ${(onlyIssues ? issues : rows).length > shown ? '<div class="controls"><button class="btn ghost" data-act="more">Show more</button></div>' : ''}`}`;
  }

  function gameAndReview(h: number) {
    const g = storedGames().find(x => x.h === h)!;
    const side = mySide(g, app.store.settings.playerNames)!;
    return { g, side, r: reviewGame(app.store, g, side) };
  }

  async function findMistakes(h: number) {
    const { g, side, r } = gameAndReview(h);
    busy = h;
    progress = '';
    render();
    const start = r.kind === 'no-rep' ? 0 : r.ply;
    const end = Math.min(g.moves.length, MAX_PLY);
    const mine = [];
    for (let i = start; i < end; i++) if (replay(g.moves.slice(0, i)).at(-1)!.turn === side) mine.push(i);
    let result: { finding?: Finding; checkedTo: number; note?: string } = { checkedTo: end };
    let worst: Finding | undefined;
    try {
      for (const [n, i] of mine.entries()) {
        if (busy !== h) return;
        progress = `Checking your move ${n + 1} of ${mine.length}...`;
        const box = el.querySelector('.review-progress');
        if (box) box.textContent = progress;
        const c = await checkMove(g.moves.slice(0, i), g.moves[i], MOVETIME);
        if (!c) continue;
        const v = verdict(c.loss);
        if (v === 'good') continue;
        const f = { ply: i, played: g.moves[i], best: c.best, loss: c.loss, v };
        if (!worst || (v !== 'inaccuracy' && worst.v === 'inaccuracy')) worst = f;
        if (v === 'mistake' || v === 'blunder') break;
      }
      result = { finding: worst, checkedTo: end };
    } catch {
      result = { checkedTo: end, note: engine.error || 'The engine could not run in this browser.' };
    }
    found.set(h, result);
    busy = undefined;
    render();
  }

  el.addEventListener('click', e => {
    const t = e.target as HTMLElement;
    const filter = t.closest<HTMLElement>('[data-filter]')?.dataset.filter;
    if (filter) { e.preventDefault(); onlyIssues = filter === 'issues'; shown = PAGE; return render(); }
    const me = t.closest<HTMLElement>('[data-me]');
    if (me) {
      setGameSide(Number(me.dataset.h), me.dataset.me as Side);
      saveExplorer();
      return render();
    }
    const btn = t.closest<HTMLElement>('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === 'names') {
      app.store.settings.playerNames = el.querySelector<HTMLInputElement>('#names')!.value.trim();
      app.persist();
      toast('Saved');
      return render();
    }
    if (act === 'more') { shown += PAGE; return render(); }
    if (act === 'lishogi') {
      const user = el.querySelector<HTMLInputElement>('#li-user')!.value.trim();
      if (!/^[\w-]{2,30}$/.test(user)) { toast('Enter a lishogi username'); return; }
      syncing = true;
      typedUser = user;
      syncNote = 'Reading games from lishogi...';
      render();
      syncLishogi(app, user, n => {
        const note = el.querySelector('#li-note');
        if (note) note.textContent = `Read ${n} games...`;
      }).then(({ added, read }) => {
        syncNote = `Read ${plural(read, 'game')} from lishogi and added ${plural(added, 'new game')}.`;
      }).catch((err: Error) => {
        syncNote = err.message;
      }).finally(() => { syncing = false; render(); });
      return;
    }
    const h = Number(btn.dataset.h);
    if (act === 'unset-me') {
      e.preventDefault();
      setGameSide(h, undefined);
      const g = storedGames().find(x => x.h === h);
      if (g && mySide(g, app.store.settings.playerNames)) {
        // The name still matches: flip to the other side instead.
        setGameSide(h, mySide(g, app.store.settings.playerNames) === 'sente' ? 'gote' : 'sente');
      }
      saveExplorer();
      return render();
    }
    const { side, r } = gameAndReview(h);
    const rep = app.store[side];
    if (act === 'requeue' && r.expected) {
      gradeMove(rep, r.pos, r.expected, false);
      app.persist();
      toast(`${moveLabel(r.pos, r.expected, notation())} will come up in your next training session`);
      return;
    }
    if (act === 'prepare' && r.played) {
      addLine(rep, side, [...r.path, r.played]);
      app.persist();
      location.hash = buildLink(side, [...r.path, r.played]);
      return;
    }
    if (act === 'add-played' && r.played) {
      const n = addLine(rep, side, [...r.path, r.played]);
      app.persist();
      toast(n ? `Added ${moveLabel(r.pos, r.played, notation())} to your ${sideName(side)} repertoire` : 'Already in your repertoire');
      return render();
    }
    if (act === 'mistakes' && busy === undefined) { findMistakes(h); return; }
    if (act === 'correct') {
      const f = found.get(h)?.finding;
      if (!f) return;
      const g = storedGames().find(x => x.h === h)!;
      const path = g.moves.slice(0, f.ply);
      const n = addLine(rep, side, [...path, f.best]);
      app.persist();
      const p = replay(path).at(-1)!;
      toast(n ? `Added ${moveLabel(p, f.best, notation())} to your ${sideName(side)} repertoire` : 'Already in your repertoire');
      return render();
    }
  });

  queueMicrotask(render);
  return { el, destroy() { busy = undefined; engine.stop(); } };
}
