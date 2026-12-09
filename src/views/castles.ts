import { parseSquareName } from 'shogiops/util';
import type { Square } from 'shogiops/types';
import { sideMark, type App, type View } from '../app';
import { Board, type Arrow, type Side } from '../board';
import { CASTLES, cardFor, cardKey, castleById, learningOrder, missing, nextCastle, playOwn, startFor, targets, withTurn, type Castle } from '../castles';
import {
  answersToCastle, answersToStrategy, castleStats, loadCastleStats, opponentsOf, pct, planOpponent, rookStrategy,
  strategiesFor, strategyName, STRATEGIES, type Matchup, type OpponentPlan, type Strategy,
} from '../castleStats';
import { makeSfen } from 'shogiops/sfen';
import { engine } from '../engine';
import { planArrows, planHtml } from '../plan';
import { moveLabel, play, type Pos } from '../shogi';
import { describeDue, grade, isDue, isNew } from '../srs';
import { esc, plural, toast } from '../ui';

const LETTER: Record<string, [string, string]> = {
  king: ['K', '玉'], gold: ['G', '金'], silver: ['S', '銀'], knight: ['N', '桂'],
  lance: ['L', '香'], pawn: ['P', '歩'], bishop: ['B', '角'], rook: ['R', '飛'],
};
const OPPONENT_DELAY = 450;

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

const castleName = (id: string) => castleById(id)?.name ?? id;

/** Rows of castles with pro games and a score bar; clicking one practices it. */
function matchupRows(rows: Matchup[], limit = 6): string {
  if (!rows.length) return '<p class="muted small sb-body">No professional games with this matchup yet.</p>';
  return `<div class="mu-head"><span>Castle</span><span>Pro games</span><span>Score</span></div>` + rows.slice(0, limit).map(m => `
    <div class="mu-row" data-castle="${esc(m.id)}" role="button" tabindex="0">
      <span class="title">${esc(castleName(m.id))}</span>
      <span class="n">${m.games}</span>
      <span class="score"><span class="bar"><span style="width:${Math.round(m.score * 100)}%"></span></span>${pct(m.score)}</span>
    </div>`).join('');
}

interface Want { castle?: string; strategy?: Strategy }

export function castlesView(app: App, initialSide: Side, initialId?: string, initialWant: Want = {}, initialTab: 'build' | 'pick' = 'build'): View {
  const el = document.createElement('div');
  el.className = 'layout';
  let side: Side = initialSide;
  const oppSide = (): Side => (side === 'sente' ? 'gote' : 'sente');
  const cards = app.store.castles;
  let tab = initialTab;
  let castle: Castle | undefined = (initialId && castleById(initialId)) || nextCastle(cards, side) || learningOrder()[0];
  let want: Want = initialWant;
  let plan: OpponentPlan | undefined;
  let oppIdx = 0;
  let history: { pos: Pos; oppIdx: number; moves: number }[] = [];
  let moves: { side: Side; label: string }[] = [];
  let own = 0;
  let pos = startFor(side);
  let hint = false;
  let solved = false;
  let graded = false;
  let result = '';
  let timer = 0;
  let pickWant: Want = { strategy: 'static' };
  /** The engine's attacking plan once the castle is built: undefined while not asked, [] while thinking. */
  let attack: string[] | undefined;
  const notation = () => app.store.settings.notation;
  let gone = false;

  const board = new Board({ onMove: usi => move(usi) });
  const col = document.createElement('section');
  col.className = 'board-col';
  col.appendChild(board.el);
  const panel = document.createElement('div');
  panel.className = 'panel';
  el.append(col, panel);

  const theirTurn = () => !!plan && oppIdx < plan.moves.length && moves.length % 2 === (side === 'sente' ? 1 : 0);

  function reset() {
    clearTimeout(timer);
    pos = startFor(side);
    history = [];
    moves = [];
    own = 0;
    oppIdx = 0;
    hint = false;
    solved = false;
    graded = false;
    result = '';
    attack = undefined;
    // Sente moves first, so the opponent starts when you play Gote.
    if (plan && side === 'gote') timer = window.setTimeout(opponentMove, OPPONENT_DELAY);
  }

  function load(c: Castle | undefined, w: Want = {}) {
    castle = c;
    want = w;
    plan = castle ? planOpponent(castle.id, oppSide(), w) : undefined;
    reset();
    const id = castle ? `&c=${castle.id}` : '';
    const vs = w.castle ? `&vs=${w.castle}` : w.strategy ? `&vss=${w.strategy}` : '';
    syncUrl(`${id}${vs}`);
    render();
  }

  let urlRest = '';
  function syncUrl(rest = urlRest) {
    urlRest = rest;
    window.history.replaceState(null, '', `#/castles?side=${side}${rest}${tab === 'pick' ? '&tab=pick' : ''}`);
  }

  /** Plays the opponent's next build move that is still legal and captures nothing. */
  function opponentMove() {
    if (!plan || solved) return;
    while (oppIdx < plan.moves.length) {
      const u = plan.moves[oppIdx++];
      const at = withTurn(pos, oppSide());
      const target = at.board.pieceAt(squareOf(u.slice(2, 4)));
      const next = !u.includes('*') && !target ? play(at, u) : undefined;
      if (!next) continue;
      moves.push({ side: oppSide(), label: moveLabel(at, u, notation()) });
      pos = withTurn(next, side);
      lastOpp = u;
      break;
    }
    render();
  }
  let lastOpp: string | undefined;

  function move(usi: string) {
    if (!castle || solved) return render();
    const next = playOwn(pos, usi, side);
    if (!next) return render();
    history.push({ pos, oppIdx, moves: moves.length });
    moves.push({ side, label: moveLabel(pos, usi, notation()) });
    own++;
    pos = next;
    lastOpp = undefined;
    if (!missing(pos, targets(castle, side)).length) finish();
    render();
    if (!solved && plan && oppIdx < plan.moves.length) timer = window.setTimeout(opponentMove, OPPONENT_DELAY);
  }

  function finish() {
    if (!castle) return;
    solved = true;
    clearTimeout(timer);
    findAttack();
    const par = castle.par ?? 25;
    const good = !hint && own <= par + 3;
    if (!graded) {
      cards[cardKey(castle, side)] = grade(cardFor(cards, castle, side), good);
      app.persist();
      graded = true;
    }
    result = good
      ? `Built in ${plural(own, 'move')}${castle.par ? ` (the study does it in ${castle.par})` : ''}. Well done.`
      : hint
        ? `Built with a hint. This castle comes back soon for another try.`
        : `Built in ${plural(own, 'move')}, more than the ${castle.par} the study needs. It comes back soon so you can do it faster.`;
  }

  /** Asks the engine where the attack goes from the finished castle. */
  function findAttack() {
    if (!engine.supported()) return;
    attack = [];
    const at = pos;
    engine.analyze([], { movetime: 2000, sfen: makeSfen(at) }).then(a => {
      if (gone || pos !== at) return;
      attack = a.lines[0]?.pv.slice(0, 6) ?? [];
      render();
    }).catch(() => { attack = undefined; });
  }

  function arrows(): Arrow[] {
    if (castle && solved && attack?.length) return planArrows(pos, attack, side);
    if (!castle || (!hint && !solved)) return [];
    return missing(pos, targets(castle, side)).map(t => ({ usi: t.key, brush: 'alternative1', piece: { role: t.role, color: t.color } }));
  }

  function statusFor(c: Castle, s: Side): string {
    const card = cards[cardKey(c, s)];
    if (!card || isNew(card)) return '<span class="muted">New</span>';
    return isDue(card) ? '<span class="due">Due</span>' : `<span class="muted">${esc(describeDue(card))}</span>`;
  }

  /** What the opponent has shown so far, and what pros build against it. */
  function opponentHtml(c: Castle): string {
    if (!castleStats()) return '';
    if (!plan) return '<p class="muted small">Your opponent stands still for this castle: no professional build order for them yet.</p>';
    const oppCastle = castleById(plan.castle)!;
    const built = !missing(pos, targets(oppCastle, oppSide())).length;
    const oppMoves = moves.filter(m => m.side !== side).length;
    const strat = oppMoves ? rookStrategy(pos, oppSide()) : undefined;
    const ranged = strat && strat !== 'static';
    const reveal = built || solved || oppIdx >= plan.moves.length;
    let read: string;
    if (!oppMoves) read = 'Your opponent has not moved yet. Watch their rook: it tells you which castle to build.';
    else if (reveal) read = `Your opponent built the <strong>${esc(oppCastle.name)}</strong>${strat ? ` with a ${esc(strategyName(strat).toLowerCase())}` : ''}.`;
    else if (ranged) read = `Your opponent swung the rook: <strong>${esc(strategyName(strat))}</strong>. Their king will castle on the other side.`;
    else read = 'Your opponent is keeping the rook home so far: a static rook game.';

    // Advice: what pros build against their castle once known, otherwise against their strategy.
    let advice = '';
    const rows = reveal ? answersToCastle(plan.castle) : strat && (ranged || oppMoves >= 3) ? answersToStrategy(strat) : [];
    if (rows.length) {
      const against = reveal ? `the ${oppCastle.name}` : `a ${strategyName(strat!).toLowerCase()}`;
      const mine = rows.find(r => r.id === c.id);
      advice = `<h3 class="mu-title">What pros build against ${esc(against)}</h3>${matchupRows(rows, 4)}
        <p class="small muted sb-body">${mine
          ? `Your ${esc(c.name)} scored ${pct(mine.score)} against ${esc(against)} in ${plural(mine.games, 'pro game')}.`
          : `Pros did not build the ${esc(c.name)} against ${esc(against)} in these games.`}</p>`;
    }
    return `<div class="opp-read"><p>${read}</p></div>${advice}`;
  }

  function buildHtml(c: Castle): string {
    const ts = targets(c, side);
    const left = missing(pos, ts);
    const done = new Set(targets(c, 'sente').filter((_, i) => !left.includes(ts[i])).map(t => t.key));
    const moveLine = moves.map((m, i) => `<span><span class="num">${i + 1}.</span>${sideMark(m.side)}${esc(m.label)}</span>`).join(' ');
    return `
      <div class="sb-body">
        <p>Build this castle while your opponent builds one of their own, taken from a real professional game.${c.par ? ` The study builds it in ${plural(c.par, 'move')}.` : ''}</p>
        ${diagram(c, notation(), done)}
        <p class="small">${solved ? `<span class="ok">${esc(result)}</span>` : `${plural(own, 'move')} played · ${plural(left.length, 'piece')} still to place`}</p>
        ${solved && attack ? attack.length
          ? planHtml(pos, attack, side, notation(), moves.length + 1, 'Your castle is ready. This is where the attack goes next, from the engine: the green arrows are your moves, the red ones the replies to expect.')
          : '<p class="muted small">Working out where your attack goes next...</p>' : ''}
      </div>
      ${moves.length ? `<div class="practice-line">${moveLine}</div>` : ''}
      <div class="sb-body">${opponentHtml(c)}</div>
      <div class="sb-actions">
        ${solved
          ? '<button class="sb-action primary" data-act="next">Next castle</button><button class="sb-action" data-act="again">Build it again</button>'
          : `<button class="sb-action" data-act="hint" ${hint ? 'disabled' : ''}>I don't know, show where the pieces go</button>
             <button class="sb-action" data-act="undo" ${history.length ? '' : 'disabled'}>Undo the last move</button>
             <button class="sb-action" data-act="again" ${moves.length ? '' : 'disabled'}>Start over</button>`}
        <button class="sb-action" data-act="new-opp">Play against a different opponent castle</button>
        ${solved ? '' : '<button class="sb-action" data-act="next">Skip this castle</button>'}
      </div>
      ${castleFacts(c)}
      <div class="section">
        <h3>All castles <span class="muted small">${CASTLES.length}</span></h3>
        <div class="sb-list">${learningOrder().map(x => {
          const n = castleStats()?.castles[x.id]?.n;
          return `<div class="sb-item castle-row${x === c ? ' on' : ''}" data-castle="${x.id}" role="button" tabindex="0">
          <span class="grow"><span class="title">${esc(x.name)}</span><span class="desc">${x.par ? `${x.par} moves · ` : ''}${n ? `${n} pro games · ` : ''}☗ ${statusFor(x, 'sente')} · ☖ ${statusFor(x, 'gote')}</span></span>
        </div>`;
        }).join('')}</div>
        <p class="muted small">Castle diagrams from the lishogi study <a href="https://lishogi.org/study/x2I2HtA5" target="_blank" rel="noopener">Shogi Castles</a>. Matchups from ${castleStats() ? `${castleStats()!.games.toLocaleString('en-US')} professional games on shogidb2.com` : 'professional games'}.</p>
      </div>`;
  }

  /** How the castle does against each strategy and castle in pro games. */
  function castleFacts(c: Castle): string {
    const vs = strategiesFor(c.id);
    const opps = opponentsOf(c.id);
    const lore = `${c.precursor ? `Builds on: ${esc(c.precursor)}. ` : ''}${c.evolutions && !/^none/i.test(c.evolutions[0]) ? `Can grow into: ${esc(c.evolutions.join(', '))}. ` : ''}<a href="${esc(c.url)}" target="_blank" rel="noopener">Read about it on lishogi</a>`;
    return `<div class="section">
      <h3>The ${esc(c.name)} in pro games</h3>
      ${vs.length ? `<div class="mu-head"><span>Against</span><span>Pro games</span><span>Score</span></div>${vs.map(x => `
        <div class="mu-row static"><span class="title">${esc(strategyName(x.s))}</span><span class="n">${x.m.games}</span>
        <span class="score"><span class="bar"><span style="width:${Math.round(x.m.score * 100)}%"></span></span>${pct(x.m.score)}</span></div>`).join('')}` : '<p class="muted small">Not seen in the professional games yet.</p>'}
      ${opps.length ? `<p class="small muted" style="margin-top:10px">Most often met: ${opps.slice(0, 4).map(o => `${esc(castleName(o.id))} (${o.games})`).join(', ')}.</p>` : ''}
      <p class="muted small">${lore}</p>
    </div>`;
  }

  function pickHtml(): string {
    const seen = Object.entries(castleStats()?.castles ?? {}).sort((a, b) => b[1].n - a[1].n);
    const rows = pickWant.castle ? answersToCastle(pickWant.castle) : answersToStrategy(pickWant.strategy ?? 'static');
    const label = pickWant.castle ? `the ${castleName(pickWant.castle)}` : `a ${strategyName(pickWant.strategy ?? 'static').toLowerCase()}`;
    return `
      <div class="sb-body">
        <p>Pick what your opponent is doing. The list shows the castles professionals built against it, how often, and how they scored. Click one to practice building it against that setup.</p>
        <p class="sb-label">Their rook</p>
        <div class="chips">${STRATEGIES.map(s => `<button class="chip${!pickWant.castle && pickWant.strategy === s.id ? ' on' : ''}" data-pick-s="${s.id}" title="${esc(s.desc)}">${esc(s.name)}</button>`).join('')}</div>
        <p class="sb-label">Or their castle</p>
        <select id="pick-castle"><option value="">Choose a castle</option>${seen.map(([id, x]) => `<option value="${esc(id)}" ${pickWant.castle === id ? 'selected' : ''}>${esc(castleName(id))} (${x.n})</option>`).join('')}</select>
        ${!pickWant.castle ? `<p class="muted small">${esc(STRATEGIES.find(s => s.id === pickWant.strategy)!.desc)}</p>` : ''}
      </div>
      <h3 class="mu-title">Against ${esc(label)}</h3>
      ${matchupRows(rows, 10)}
      <p class="muted small sb-body">Score counts a win as 1 and a draw as half. Small samples (under 20 games) are a rough guide only.</p>`;
  }

  function render() {
    const c = castle;
    const oppTurn = theirTurn();
    board.set(pos, { orientation: side, interactive: tab === 'build' && !!c && !solved && !oppTurn, arrows: arrows(), lastUsi: lastOpp });
    const dueCount = (s: Side) => CASTLES.filter(x => { const k = cards[cardKey(x, s)]; return k && !isNew(k) && isDue(k); }).length;
    panel.innerHTML = `
      <div class="sb-top">
        <div class="side-switch">
          <a href="#/castles?side=sente" class="${side === 'sente' ? 'on' : ''}" data-side="sente">☗ Sente${dueCount('sente') ? ` · ${dueCount('sente')}` : ''}</a>
          <a href="#/castles?side=gote" class="${side === 'gote' ? 'on' : ''}" data-side="gote">☖ Gote${dueCount('gote') ? ` · ${dueCount('gote')}` : ''}</a>
        </div>
        <h1 style="margin-top:18px">${tab === 'pick' ? 'Which castle should you build?' : c ? `Build the ${esc(c.name)}` : 'Castle trainer'}</h1>
      </div>
      <div class="tabs">
        <button class="tab${tab === 'build' ? ' on' : ''}" data-tab="build">Build a castle</button>
        <button class="tab${tab === 'pick' ? ' on' : ''}" data-tab="pick">Which castle against what</button>
      </div>
      ${tab === 'pick' ? pickHtml() : c ? buildHtml(c) : '<p class="sb-body">No castles found.</p>'}`;
  }

  panel.addEventListener('click', e => {
    const t = e.target as HTMLElement;
    const s = t.closest<HTMLElement>('[data-side]')?.dataset.side as Side | undefined;
    // Switching sides keeps the same castle, so it can be practiced mirrored.
    if (s) { e.preventDefault(); if (s !== side) { side = s; load(castle, want); } return; }
    const tb = t.closest<HTMLElement>('[data-tab]')?.dataset.tab as typeof tab | undefined;
    if (tb) { e.preventDefault(); tab = tb; syncUrl(); return render(); }
    const ps = t.closest<HTMLElement>('[data-pick-s]')?.dataset.pickS as Strategy | undefined;
    if (ps) { pickWant = { strategy: ps }; return render(); }
    const pick = t.closest<HTMLElement>('[data-castle]')?.dataset.castle;
    if (pick) {
      // From the matchup lists, practice that castle against the same setup.
      const w = tab === 'pick' ? pickWant : t.closest('.mu-row') && plan ? { castle: plan.castle } : {};
      tab = 'build';
      return load(castleById(pick), w);
    }
    const act = t.closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'hint') { hint = true; toast('Faint pieces show where the rest of the castle goes'); return render(); }
    if (act === 'undo' && history.length) {
      clearTimeout(timer);
      const h = history.pop()!;
      pos = h.pos; oppIdx = h.oppIdx; moves.length = h.moves; own--; lastOpp = undefined;
      return render();
    }
    if (act === 'again') { reset(); return render(); }
    if (act === 'new-opp') {
      const before = plan?.castle;
      for (let i = 0; i < 6; i++) { plan = castle && planOpponent(castle.id, oppSide()); if (plan?.castle !== before) break; }
      want = {};
      reset();
      if (plan) toast('New opponent. Their castle stays hidden until they build it.');
      return render();
    }
    if (act === 'next') {
      if (castle && !solved && !graded && own) {
        cards[cardKey(castle, side)] = grade(cardFor(cards, castle, side), false);
        app.persist();
      }
      const order = learningOrder();
      const n = nextCastle(cards, side);
      return load(n && n !== castle ? n : order[(order.indexOf(castle!) + 1) % order.length]);
    }
  });
  panel.addEventListener('change', e => {
    const t = e.target as HTMLSelectElement;
    if (t.id === 'pick-castle') { pickWant = t.value ? { castle: t.value } : { strategy: 'static' }; render(); }
  });
  panel.addEventListener('keydown', e => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-castle]');
    if (row && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); row.click(); }
  });

  queueMicrotask(render);
  loadCastleStats().then(() => { if (gone) return; if (!plan && castle) load(castle, want); else render(); });
  return { el, destroy() { gone = true; clearTimeout(timer); board.destroy(); } };
}

const squareOf = (name: string) => parseSquareName(name) as Square;
