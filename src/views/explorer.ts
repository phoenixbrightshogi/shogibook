import { lineParam, sideMark, type App, type View } from '../app';
import { Board, type Side } from '../board';
import { DBS, dbAvailable, dbInfo, dbMovesAt, loadAllDbs, type DbId } from '../databases';
import { addGame, clearExplorer, explorer, movesAt, positionCount, saveExplorer } from '../explorer';
import { decodeGameFile, parseGameText } from '../games';
import { engine, verdict } from '../engine';
import { EnginePanel } from '../enginePanel';
import type { EngineCheck } from '../repertoire';
import { checkMove } from '../review';
import { openingStrip } from '../library';
import { mistakeBadge, mistakeWhy } from '../mistakes';
import { moveLabel, posKey, replay, type Pos } from '../shogi';
import { esc, icon, plural, toast } from '../ui';

const GAME_FILE = /\.(kif|kifu|csa)$/i;
const CHECK_MOVETIME = 700;
const MAX_CHECKS = 8;

/** Engine verdicts on played moves, kept for this browser session. */
const checks = new Map<string, EngineCheck>();
const checkKey = (p: Pos, usi: string) => `${posKey(p)}|${usi}`;

type Source = 'mine' | DbId;
const SOURCES: Source[] = ['pro', 'engine', 'lishogi', 'club', 'amateur', 'mine'];
const isSource = (s: string | null | undefined): s is Source => !!s && (SOURCES as string[]).includes(s);

export function explorerView(app: App, initialLine: string[], initialSource?: string | null): View {
  const el = document.createElement('div');
  el.className = 'layout';
  let source: Source = isSource(initialSource) ? initialSource : explorer().games ? 'mine' : 'pro';
  const movesHere = (p: Pos) => (source === 'mine' ? movesAt(p) : dbMovesAt(source, p));
  loadAllDbs().then(() => {
    // Without a chosen source, fall back to engine games if the pro file is missing.
    if (!isSource(initialSource) && source === 'pro' && dbInfo('pro') === null && dbInfo('engine')) source = 'engine';
    if (el.isConnected) render();
  });
  let line = initialLine;
  let positions = replay(line);
  line = line.slice(0, positions.length - 1);
  let ply = line.length;
  let orientation: Side = 'sente';
  let importing = false;
  let progress = '';
  const notation = () => app.store.settings.notation;
  let bestUsi: string | undefined;
  let lastEngineKey: string | undefined;
  let checking = false;
  let checkProgress = '';

  const board = new Board({ onMove: usi => playMove(usi) });
  const enginePanel = new EnginePanel({
    app,
    onPlay: usi => playMove(usi),
    onBest: usi => { bestUsi = usi; board.setArrows(arrows()); },
  });

  function arrows() {
    const p = positions[ply];
    const top = movesHere(p).slice(0, 3).map((m, i) => ({ usi: m.usi, brush: i === 0 ? 'alternative1' as const : 'alternative2' as const }));
    const best = bestUsi && !top.some(a => a.usi === bestUsi) ? [{ usi: bestUsi, brush: 'alternative0' as const }] : [];
    return [...top, ...best];
  }

  function checkBadge(p: Pos, usi: string): string {
    const c = checks.get(checkKey(p, usi));
    if (!c) return '';
    const v = verdict(c.loss);
    if (v === 'good') return '<span class="badge good" title="The engine agrees with this move">Engine OK</span>';
    const best = esc(moveLabel(p, c.best, notation()));
    const name = { inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder' }[v];
    return `<span class="badge ${v}" title="Loses about ${c.loss} centipawns. Engine prefers ${best}">${name} · engine: ${best}</span>`;
  }

  async function runChecks() {
    const p = positions[ply];
    const path = line.slice(0, ply);
    const todo = movesHere(p).slice(0, MAX_CHECKS).filter(m => !checks.has(checkKey(p, m.usi)));
    checking = true;
    engine.stop();
    lastEngineKey = undefined;
    render();
    let flagged = 0;
    for (let i = 0; i < todo.length && checking; i++) {
      const status = panel.querySelector('.check-status');
      if (status) status.textContent = `Checking move ${i + 1} of ${todo.length}...`;
      try {
        const c = await checkMove(path, todo[i].usi, CHECK_MOVETIME);
        if (c) { checks.set(checkKey(p, todo[i].usi), c); if (verdict(c.loss) !== 'good') flagged++; }
      } catch {
        checkProgress = engine.error || 'The engine stopped.';
        checking = false;
        return render();
      }
    }
    const finished = checking;
    checking = false;
    if (positions[ply] !== p) return;
    checkProgress = finished ? (flagged ? `${plural(flagged, 'move')} flagged.` : 'Done.') : 'Stopped.';
    render();
  }
  const col = document.createElement('section');
  col.className = 'board-col';
  col.appendChild(board.el);
  const panel = document.createElement('aside');
  panel.className = 'panel';
  el.append(col, panel);

  function stopChecks() {
    if (checking) { checking = false; engine.stop(); }
    checkProgress = '';
  }

  function playMove(usi: string) {
    stopChecks();
    if (line[ply] !== usi) {
      line = [...line.slice(0, ply), usi];
      positions = replay(line);
    }
    ply = Math.min(ply + 1, positions.length - 1);
    render();
  }

  function goTo(n: number) {
    stopChecks();
    ply = Math.max(0, Math.min(n, line.length));
    render();
  }

  function render() {
    const p = positions[ply];
    const moves = movesHere(p);
    board.set(p, {
      orientation,
      interactive: true,
      lastUsi: line[ply - 1],
      arrows: arrows(),
    });
    const lp = lineParam(line.slice(0, ply));
    history.replaceState(null, '', `#/explorer${lp}${lp ? '&' : '?'}db=${source}`);
    const d = explorer();
    const total = moves.reduce((t, m) => t + m.n, 0);
    const db = source === 'mine' ? undefined : dbInfo(source);
    const hasData = source === 'mine' ? d.games > 0 : !!db;
    const tabs = SOURCES.filter(s => s === 'mine' || s === source || dbAvailable(s)).map(s => {
      const label = s === 'mine' ? 'My games' : DBS[s].name;
      return `<button class="tab${s === source ? ' on' : ''}" data-source="${s}">${label}</button>`;
    }).join('');
    const headCount = source === 'mine'
      ? `${plural(d.games, 'game')} · ${plural(positionCount(), 'position')}`
      : db ? `${plural(db.games, 'game')} · updated ${esc(db.built)}` : db === null ? 'Coming soon' : 'Loading...';
    const emptyHere = source === 'mine' ? 'None of your games reached this position.' : `No ${DBS[source].name.toLowerCase()} reached this position often enough to count.`;
    const intro = source === 'mine'
      ? '<p class="small">Import your own game records to see which replies come up most often. Shogibook then shows these numbers in the builder and uses them to pick the opponent\'s moves in training.</p>'
      : db === null ? `<p class="small">The ${DBS[source].name.toLowerCase()} statistics are not available yet. Check back soon.</p>` : '<p class="muted small">Loading...</p>';

    const rows = moves.map(m => {
      const sw = Math.round((m.s / m.n) * 100);
      const gw = Math.round((m.g / m.n) * 100);
      return `<div class="row ex-row" data-usi="${m.usi}" role="button" tabindex="0">
        <span class="move">${esc(moveLabel(p, m.usi, notation()))}${mistakeBadge(p, m.usi)}</span>
        <span class="meta">${m.n} ${m.n === 1 ? 'game' : 'games'} · ${Math.round(m.share * 100)}% ${checkBadge(p, m.usi)}</span>
        <span class="result-bar" title="Sente won ${sw}%, Gote won ${gw}%, other ${100 - sw - gw}%">
          <span class="sw" style="width:${sw}%"></span><span class="gw" style="width:${gw}%"></span>
        </span>
      </div>`;
    }).join('');

    const crumbs = line.map((usi, i) =>
      `<button class="crumb${i === ply - 1 ? ' on' : ''}${i >= ply ? ' ahead' : ''}" data-ply="${i + 1}"><span class="num">${i + 1}</span>${sideMark(positions[i].turn)}${esc(moveLabel(positions[i], usi, notation()))}</button>`).join('');

    panel.innerHTML = `
      <div class="panel-head">
        <h2>Explorer</h2>
        <span class="muted small">${headCount}</span>
      </div>
      <div class="tabs">${tabs}</div>
      ${source !== 'mine' ? `<p class="muted small">${esc(DBS[source].about)} Only positions reached in at least ${db?.minGames ?? 3} games are included.</p>` : ''}
      ${hasData ? `
        ${openingStrip(line.slice(0, ply))}
        <div class="crumbs">${crumbs || '<span class="muted">Starting position</span>'}</div>
        ${ply ? mistakeWhy(positions[ply - 1], line[ply - 1], notation(), { playButton: true }) : ''}
        <div class="controls">
          <button class="icon-btn" data-nav="first" title="Start position" aria-label="Start position">${icon('first')}</button>
          <button class="icon-btn" data-nav="back" title="Back (Left arrow)" aria-label="Back">${icon('back')}</button>
          <button class="icon-btn" data-nav="forward" title="Most played move (Right arrow)" aria-label="Forward">${icon('forward')}</button>
          <button class="icon-btn" data-nav="flip" title="Flip board" aria-label="Flip board">${icon('flip')}</button>
          <a class="btn small ghost" href="#/build/sente${lineParam(line.slice(0, ply))}">Open in ☗ builder</a>
          <a class="btn small ghost" href="#/build/gote${lineParam(line.slice(0, ply))}">Open in ☖ builder</a>
        </div>
        <div class="section">
          <h3>Moves played here <span class="muted">${total ? plural(total, 'game') : ''}</span></h3>
          ${rows || `<p class="muted">${emptyHere}</p>`}
          ${rows ? '<p class="legend small muted"><span class="key sw"></span>Sente won <span class="key gw"></span>Gote won</p>' : ''}
          ${rows && !p.isEnd() ? `<div class="controls">
            ${checking
              ? '<button class="btn small ghost" data-act="stop-check">Stop</button>'
              : `<button class="btn small" data-act="check" title="Ask the engine how good each played move is">Check these moves with the engine</button>`}
            <span class="check-status muted small">${esc(checkProgress)}</span>
          </div>` : ''}
        </div>
` : intro}
      <div class="engine-slot"></div>
      ${source === 'mine' ? `<div class="section">
        <h3>Import games</h3>
        <label class="dropzone ${importing ? 'busy' : ''}">
          <input type="file" id="ex-files" multiple accept=".kif,.kifu,.csa" hidden>
          <strong>${importing ? 'Importing...' : 'Drop KIF or CSA files here'}</strong>
          <span class="muted small">${importing ? esc(progress) : 'or click to choose files'}</span>
        </label>
        <div class="controls">
          <label class="btn small ghost file">Choose a folder<input type="file" id="ex-folder" webkitdirectory multiple hidden></label>
          ${d.games ? '<button class="btn small ghost danger" data-act="clear">Clear explorer</button>' : ''}
        </div>
        ${!importing && progress ? `<p class="small ok">${esc(progress)}</p>` : ''}
        <p class="muted small">Files stay on this device. Nothing is uploaded. Handicap games are skipped, and the first ${explorer().depth} moves of each game are counted. Tip: on lishogi you can download each of your games as KIF.</p>
      </div>` : ''}`;

    const slot = panel.querySelector('.engine-slot');
    if (slot) {
      slot.replaceWith(enginePanel.el);
      const key = line.slice(0, ply).join(',');
      if (!checking && key !== lastEngineKey) {
        lastEngineKey = key;
        enginePanel.setPosition(line.slice(0, ply), p);
      }
    }
  }

  async function importFiles(files: File[]) {
    const list = files.filter(f => GAME_FILE.test(f.name));
    if (!list.length) { toast('No .kif, .kifu or .csa files found'); return; }
    importing = true;
    let added = 0, dupes = 0, skipped = 0, failed = 0;
    for (let i = 0; i < list.length; i++) {
      try {
        const text = decodeGameFile(await list[i].arrayBuffer());
        const r = parseGameText(text, list[i].name);
        skipped += r.skipped;
        failed += r.failed;
        for (const g of r.games) { if (addGame(g)) added++; else dupes++; }
      } catch {
        failed++;
      }
      if (i % 25 === 0) {
        progress = `${i + 1} of ${plural(list.length, 'file')} read`;
        render();
        await new Promise(r => setTimeout(r));
      }
    }
    const ok = await saveExplorer();
    importing = false;
    const parts = [`Added ${plural(added, 'game')}`];
    if (dupes) parts.push(`${dupes} already imported`);
    if (skipped) parts.push(`${skipped} handicap or custom-start skipped`);
    if (failed) parts.push(`${failed} could not be read`);
    progress = parts.join(', ') + '.';
    if (!ok) progress += ' Could not save: your browser may be blocking storage, so these games will be gone after a reload.';
    render();
  }

  panel.addEventListener('change', e => {
    const input = e.target as HTMLInputElement;
    if ((input.id === 'ex-files' || input.id === 'ex-folder') && input.files) importFiles([...input.files]);
  });
  panel.addEventListener('dragover', e => { e.preventDefault(); });
  panel.addEventListener('drop', e => {
    e.preventDefault();
    if (!importing && e.dataTransfer?.files.length) importFiles([...e.dataTransfer.files]);
  });

  panel.addEventListener('click', async e => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-act="clear"]')) {
      if (!confirm('Delete all imported game statistics from this browser? Your repertoires are not affected.')) return;
      await clearExplorer();
      progress = '';
      return render();
    }
    const src = t.closest<HTMLElement>('[data-source]')?.dataset.source;
    if (isSource(src) && src !== source) { stopChecks(); source = src; return render(); }
    const act = t.closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'check' && !checking) return void runChecks();
    if (act === 'stop-check') { checking = false; engine.stop(); return; }
    const c = t.closest<HTMLElement>('[data-ply]');
    if (c) return goTo(Number(c.dataset.ply));
    const n = t.closest<HTMLElement>('[data-nav]')?.dataset.nav;
    if (n === 'first') return goTo(0);
    if (n === 'back') return goTo(ply - 1);
    if (n === 'forward') return forward();
    if (n === 'flip') { orientation = orientation === 'sente' ? 'gote' : 'sente'; return render(); }
    const pl = t.closest<HTMLElement>('[data-play]');
    if (pl) { playMove(pl.dataset.play!); return; }
    const row = t.closest<HTMLElement>('.row[data-usi]');
    if (row) playMove(row.dataset.usi!);
  });
  panel.addEventListener('keydown', e => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('.row[data-usi]');
    if (row && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); playMove(row.dataset.usi!); }
  });

  function forward() {
    if (ply < line.length) return goTo(ply + 1);
    const top = movesHere(positions[ply])[0];
    if (top) playMove(top.usi);
  }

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
      checking = false;
      document.removeEventListener('keydown', onKey);
      enginePanel.destroy();
      board.destroy();
    },
  };
}
