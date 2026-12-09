import { lineParam, type App, type View } from '../app';
import type { Side } from '../board';
import { addLine } from '../repertoire';
import { parseMoveText } from '../shogi';
import { defaultStore, exportBackup, readBackup } from '../storage';
import { esc, plural, toast } from '../ui';

export function settingsView(app: App): View {
  const el = document.createElement('div');
  el.className = 'page narrow';

  function render() {
    const s = app.store.settings;
    el.innerHTML = `
      <section class="hero slim"><div><h1>Settings</h1></div></section>
      <section class="card">
        <h2>Board</h2>
        <div class="setting">
          <div><strong>Pieces</strong><p class="muted small">International pieces show how each piece moves.</p></div>
          <div class="seg">
            <button data-pieces="intl" class="${s.pieces === 'intl' ? 'on' : ''}">International</button>
            <button data-pieces="kanji" class="${s.pieces === 'kanji' ? 'on' : ''}">Kanji</button>
          </div>
        </div>
        <div class="setting">
          <div><strong>Move notation</strong><p class="muted small">Western (P-76) or Japanese (７六歩).</p></div>
          <div class="seg">
            <button data-notation="western" class="${s.notation === 'western' ? 'on' : ''}">Western</button>
            <button data-notation="japanese" class="${s.notation === 'japanese' ? 'on' : ''}">Japanese</button>
          </div>
        </div>
        <div class="setting">
          <div><strong>Move arrows</strong><p class="muted small">Show your repertoire moves and the engine's choice on the board while building.</p></div>
          <div class="seg">
            <button data-arrows="on" class="${s.showArrows ? 'on' : ''}">On</button>
            <button data-arrows="off" class="${!s.showArrows ? 'on' : ''}">Off</button>
          </div>
        </div>
        <div class="setting">
          <div><strong>Engine scores</strong><p class="muted small">Show the engine's score for each move in the move table. The engine runs on your device.</p></div>
          <div class="seg">
            <button data-evals="on" class="">On</button>
            <button data-evals="off" class="on">Off</button>
          </div>
        </div>
      </section>
      <section class="card">
        <h2>Your rating</h2>
        <p class="muted small">Used to decide which moves your opponents are likely to play. Under 1500, the builder and trainer use games between lishogi players under 1500; otherwise games between players rated 1500 or more.</p>
        <div class="seg" style="margin-top:8px">
          <button data-rating="1200" class="">Under 1500</button>
          <button data-rating="1700" class="">1500 to 2000</button>
          <button data-rating="2200" class="">2000 or more</button>
        </div>
      </section>
      <section class="card">
        <h2>Import a line</h2>
        <p class="muted small">Paste a KIF game record or USI moves (for example <code>7g7f 3c3d 2g2f</code>). The line must start from the normal starting position.</p>
        <textarea id="import-text" rows="6" placeholder="Paste KIF or USI moves here"></textarea>
        <div class="controls">
          <label class="inline">First
            <input id="import-limit" type="number" min="1" max="200" value="30"> moves
          </label>
          <button class="btn" data-import="sente">Add to ☗ Sente</button>
          <button class="btn" data-import="gote">Add to ☖ Gote</button>
        </div>
        <p id="import-msg" class="small"></p>
      </section>
      <section class="card">
        <h2>Backup</h2>
        <p class="muted small">Your repertoire is saved in this browser only. Export a backup to keep it safe or to move it to another device.</p>
        <div class="controls">
          <button class="btn" data-act="export">Export backup</button>
          <label class="btn ghost file">Import backup<input type="file" accept="application/json,.json" id="backup-file" hidden></label>
          <button class="btn ghost danger" data-act="reset">Delete all data</button>
        </div>
      </section>
      <section class="card">
        <h2>About</h2>
        <p class="small muted">Shogibook is free and open source under the GNU GPL v3 or later. The board and rules come from lishogi's shogiground and shogiops libraries. The kanji pieces are the Ryoko set from shogiground.</p>
      </section>`;
  }

  el.addEventListener('click', async e => {
    const t = e.target as HTMLElement;
    const s = app.store.settings;
    const b = t.closest<HTMLElement>('button');
    if (!b) return;
    if (b.dataset.pieces) { s.pieces = b.dataset.pieces as typeof s.pieces; app.applySettings(); }
    else if (b.dataset.notation) s.notation = b.dataset.notation as typeof s.notation;
    else if (b.dataset.arrows) s.showArrows = b.dataset.arrows === 'on';
    else if (b.dataset.evals) s.evals = b.dataset.evals === 'on';
    else if (b.dataset.rating) s.rating = Number(b.dataset.rating);
    else if (b.dataset.import) return doImport(b.dataset.import as Side);
    else if (b.dataset.act === 'export') return exportBackup(app.store);
    else if (b.dataset.act === 'reset') {
      if (!confirm('Delete both repertoires and all training history from this browser? This cannot be undone. Export a backup first if you might want it later.')) return;
      app.store.sente = defaultStore().sente;
      app.store.gote = defaultStore().gote;
      app.persist();
      toast('All repertoire data deleted');
      return;
    } else return;
    app.persist();
    render();
  });

  el.addEventListener('change', async e => {
    const input = e.target as HTMLInputElement;
    if (input.id !== 'backup-file' || !input.files?.[0]) return;
    try {
      const store = await readBackup(input.files[0]);
      if (!confirm('Replace your current repertoires with this backup?')) return;
      app.store.sente = store.sente;
      app.store.gote = store.gote;
      app.store.settings = store.settings;
      app.persist();
      app.applySettings();
      toast('Backup imported');
      render();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'That file could not be read.');
    }
  });

  function doImport(side: Side) {
    const text = (el.querySelector('#import-text') as HTMLTextAreaElement).value;
    const limit = Number((el.querySelector('#import-limit') as HTMLInputElement).value) || 30;
    const msg = el.querySelector('#import-msg')!;
    const res = parseMoveText(text);
    const moves = res.moves.slice(0, limit);
    if (!moves.length) { msg.textContent = res.error ?? 'No moves found.'; msg.className = 'small bad'; return; }
    const added = addLine(app.store[side], side, moves);
    app.persist();
    msg.innerHTML = `${esc(res.error ? `${res.error} Imported the moves before it. ` : '')}Added ${plural(added, 'new move')} from a ${moves.length}-move line. <a href="#/build/${side}${lineParam(moves)}">Open in builder</a>`;
    msg.className = 'small ok';
  }

  render();
  return { el };
}
