import { lineParam, sideMark, type App, type View } from '../app';
import { Board, type Side } from '../board';
import { DBS, dbAvailable, dbInfo, dbMovesAt, loadAllDbs, type DbId } from '../databases';
import { addGame, clearExplorer, explorer, movesAt, positionCount, saveExplorer } from '../explorer';
import { decodeGameFile, parseGameText } from '../games';
import { engine, verdict, type Analysis } from '../engine';
import { moveTable, type TableRow } from '../moveTable';
import { EnginePanel } from '../enginePanel';
import type { EngineCheck } from '../repertoire';
import { checkMove } from '../review';
import { currentOpening } from '../library';
import { mistakeWhy } from '../mistakes';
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
    onAnalysis: a => { analysis = a; if (a) scheduleRender(); },
  });
  let analysis: Analysis | undefined;
  let showAll = false;
  let timer: number | undefined;
  function scheduleRender() {
    if (timer) return;
    timer = window.setTimeout(() => { timer = undefined; if (el.isConnected && !importing && !checking) render(); }, 500);
  }

  function arrows() {
    const p = positions[ply];
    const top = movesHere(p).slice(0, 1).map(m => ({ usi: m.usi, brush: 'alternative1' as const }));
    const best = bestUsi && !top.some(a => a.usi === bestUsi) ? [{ usi: bestUsi, brush: 'alternative0' as const }] : [];
    return [...top, ...best];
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
  const controls = document.createElement('div');
  controls.className = 'board-controls';
  col.appendChild(controls);
  const panel = document.createElement('div');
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
    showAll = false;
    render();
  }

  function goTo(n: number) {
    stopChecks();
    ply = Math.max(0, Math.min(n, line.length));
    showAll = false;
    render();
  }

  function renderControls() {
    controls.innerHTML = [
      ['first', 'Start position'], ['back', 'Back (Left arrow)'], ['forward', 'Most played move (Right arrow)'], ['flip', 'Flip board'],
    ].map(([n, t]) => `<button data-nav="${n}" title="${t}" aria-label="${t}">${icon(n)}</button>`).join('');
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

    const rows: TableRow[] = moves.map(m => {
      const c = checks.get(checkKey(p, m.usi));
      if (!c) return { usi: m.usi };
      const v = verdict(c.loss);
      return v === 'good'
        ? { usi: m.usi, status: { text: 'Engine agrees', kind: 'ok' as const } }
        : { usi: m.usi, status: { text: `${v[0].toUpperCase()}${v.slice(1)}: engine prefers ${moveLabel(p, c.best, notation())}`, kind: 'need' as const } };
    });
    const name = currentOpening(line.slice(0, ply));
    const movesLine = line.map((usi, i) =>
      `<button class="${i === ply - 1 ? 'on' : ''}" data-ply="${i + 1}" style="${i >= ply ? 'opacity:.5' : ''}"><span class="num">${i + 1}.</span>${sideMark(positions[i].turn)}${esc(moveLabel(positions[i], usi, notation()))}</button>`).join('');
    renderControls();

    panel.innerHTML = `
      <div class="sb-top">
        <div class="sb-meta" style="justify-content:space-between">
          <span class="muted small">${headCount}</span>
          ${name ? `<span class="opening-name">${esc(name.name)}${name.japanese ? `<span class="jp">${esc(name.japanese)}</span>` : ''}</span>` : ''}
        </div>
        <h1 style="margin-top:14px">Opening explorer</h1>
        <p>${source !== 'mine' ? `${esc(DBS[source].about)} Only positions reached in at least ${db?.minGames ?? 3} games are included.` : 'Statistics from the game records you imported. They stay on this device.'}</p>
      </div>
      <div class="tabs">${tabs}</div>
      ${hasData ? `
        ${movesLine ? `<div class="moves-line" style="margin-top:14px">${movesLine}</div>` : ''}
        ${ply ? mistakeWhy(positions[ply - 1], line[ply - 1], notation(), { playButton: true }) : ''}
        ${rows.length ? moveTable({
          pos: p, line: line.slice(0, ply), rows, source,
          freqLabel: 'Played', analysis, evals: app.store.settings.evals && engine.supported(),
          notation: notation(), showAll, limit: 8,
          title: `${plural(total, 'game')} in this position`,
        }) : `<p class="sb-body muted" style="margin-top:16px">${emptyHere}</p>`}
        <div class="sb-actions">
          ${rows.length && !p.isEnd() ? (checking
            ? '<button class="sb-action" data-act="stop-check">Stop checking<span class="check-status desc"></span></button>'
            : `<button class="sb-action" data-act="check">Check these moves with the engine<span class="desc">${esc(checkProgress)}</span></button>`) : ''}
          <a class="sb-action" href="#/build/sente${lineParam(line.slice(0, ply))}">Add to my ☗ Sente repertoire<span>${icon('forward')}</span></a>
          <a class="sb-action" href="#/build/gote${lineParam(line.slice(0, ply))}">Add to my ☖ Gote repertoire<span>${icon('forward')}</span></a>
        </div>
` : `<div class="sb-body" style="margin-top:12px">${intro}</div>`}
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
          <a class="btn small ghost" href="#/review">Import from lishogi</a>
        </div>
        ${!importing && progress ? `<p class="small ok">${esc(progress)}</p>` : ''}
        <p class="muted small">Files stay on this device. Nothing is uploaded. Handicap games are skipped, and the first ${explorer().depth} moves of each game are counted.</p>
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

  el.addEventListener('click', async e => {
    const t = e.target as HTMLElement;
    if (t.closest('.sg-board, .hand')) return;
    if (t.closest('[data-show-more]')) { showAll = !showAll; return render(); }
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
    const row = t.closest<HTMLElement>('.mt-row[data-usi]');
    if (row) playMove(row.dataset.usi!);
  });
  panel.addEventListener('keydown', e => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('.mt-row[data-usi]');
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
      clearTimeout(timer);
      enginePanel.destroy();
      board.destroy();
    },
  };
}
