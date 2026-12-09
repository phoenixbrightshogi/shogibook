import { sideMark, sideName, type App, type View } from '../app';
import { Board, type Side } from '../board';
import { dbMovesAt } from '../databases';
import { openingStrip } from '../library';
import { mistakeAt, mistakeWhy } from '../mistakes';
import { movesAt } from '../explorer';
import { edgesAt, gradeMove, isMine, walk, type Repertoire } from '../repertoire';
import { moveLabel, play, posKey, replay, type Pos } from '../shogi';
import { isDue } from '../srs';
import { esc, plural } from '../ui';

interface Line {
  side: Side;
  moves: string[];
}

const MAX_DEPTH = 60;
const OPPONENT_DELAY = 450;

/** Extends a line from its end by following the repertoire, preferring branches with due moves. */
function extend(rep: Repertoire, side: Side, moves: string[], wantDue: boolean, now: number): string[] {
  const out = [...moves];
  let pos = replay(out).at(-1)!;
  const seen = new Set<string>([posKey(pos)]);
  while (out.length < MAX_DEPTH) {
    const edges = edgesAt(rep, pos);
    if (!edges.length) break;
    let pick = edges[0];
    if (isMine(side, pos)) {
      pick = (wantDue && edges.find(e => e.srs && isDue(e.srs, now))) || edges[0];
    } else {
      const dueFirst = wantDue ? edges.filter(e => hasDueBelow(rep, side, pos, e.usi, now)) : [];
      const pool = dueFirst.length ? dueFirst : edges;
      pick = weightedPick(pool, pos);
    }
    const next = play(pos, pick.usi);
    if (!next || seen.has(posKey(next))) break;
    seen.add(posKey(next));
    out.push(pick.usi);
    pos = next;
  }
  return out;
}

/** Picks an opponent reply, favoring the ones played most often in the user's games, then by pros and engines. */
function weightedPick<T extends { usi: string }>(pool: T[], pos: Pos): T {
  const counts = new Map(movesAt(pos).map(m => [m.usi, m.n]));
  const pro = new Map(dbMovesAt('pro', pos).map(m => [m.usi, m.share]));
  const eng = new Map(dbMovesAt('engine', pos).map(m => [m.usi, m.share]));
  const li = new Map(dbMovesAt('lishogi', pos).map(m => [m.usi, m.share]));
  const club = new Map(dbMovesAt('club', pos).map(m => [m.usi, m.share]));
  const weights = pool.map(e => 1 + (counts.get(e.usi) ?? 0) + 6 * (pro.get(e.usi) ?? 0) + 3 * (eng.get(e.usi) ?? 0) + 6 * (li.get(e.usi) ?? 0) + 4 * (club.get(e.usi) ?? 0));
  let r = Math.random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) {
    r -= weights[i];
    if (r < 0) return pool[i];
  }
  return pool[pool.length - 1];
}

function hasDueBelow(rep: Repertoire, side: Side, from: Pos, usi: string, now: number): boolean {
  const start = play(from, usi);
  if (!start) return false;
  const stack = [start];
  const seen = new Set<string>();
  while (stack.length) {
    const p = stack.pop()!;
    const k = posKey(p);
    if (seen.has(k)) continue;
    seen.add(k);
    for (const e of edgesAt(rep, p)) {
      if (isMine(side, p) && e.srs && isDue(e.srs, now)) return true;
      const n = play(p, e.usi);
      if (n) stack.push(n);
    }
  }
  return false;
}

/** Builds training lines. Review mode covers every due move; practice mode picks random lines. */
function buildLines(app: App, sides: Side[], practice: boolean): Line[] {
  const now = Date.now();
  const lines: Line[] = [];
  for (const side of sides) {
    const rep = app.store[side];
    const nodes = [...walk(rep).values()];
    if (practice) {
      // A line needs at least one of your moves: Sente moves first, Gote second.
      const minLength = side === 'sente' ? 1 : 2;
      const leaves = nodes.filter(n => !edgesAt(rep, n.pos).length && n.path.length >= minLength);
      for (const n of shuffle(leaves).slice(0, 10)) lines.push({ side, moves: n.path });
      continue;
    }
    const covered = new Set<string>();
    const targets = nodes
      .filter(n => isMine(side, n.pos))
      .flatMap(n => edgesAt(rep, n.pos).filter(e => e.srs && isDue(e.srs, now)).map(e => ({ n, e })))
      .sort((a, b) => a.n.path.length - b.n.path.length);
    for (const { n, e } of targets) {
      const id = `${posKey(n.pos)}|${e.usi}`;
      if (covered.has(id)) continue;
      const moves = extend(rep, side, [...n.path, e.usi], true, now);
      const ps = replay(moves);
      moves.forEach((u, i) => { if (isMine(side, ps[i])) covered.add(`${posKey(ps[i])}|${u}`); });
      lines.push({ side, moves });
    }
  }
  return lines;
}

function shuffle<T>(a: T[]): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

export function trainView(app: App, sides: Side[], practice: boolean): View {
  const el = document.createElement('div');
  el.className = 'layout';
  const notation = () => app.store.settings.notation;
  const board = new Board({ onMove: usi => onUserMove(usi) });
  const boardCol = document.createElement('section');
  boardCol.className = 'board-col';
  boardCol.appendChild(board.el);
  const panel = document.createElement('aside');
  panel.className = 'panel';
  el.append(boardCol, panel);

  const lines = buildLines(app, sides, practice);
  let li = 0;
  let idx = 0;
  let positions: Pos[] = [];
  let failedStep = false;
  let revealed = false;
  let correct = 0;
  let wrong = 0;
  let message = '';
  let messageKind: 'ok' | 'bad' | '' = '';
  let timer: number | undefined;

  const scope = sides.length === 2 ? 'all' : sides[0];
  const title = `${practice ? 'Practice' : 'Review'}: ${sides.length === 2 ? 'both repertoires' : `${sideName(sides[0])} repertoire`}`;

  function current(): Line { return lines[li]; }

  function startLine() {
    idx = 0;
    positions = replay(current().moves);
    failedStep = false;
    revealed = false;
    step();
  }

  function step() {
    const line = current();
    if (idx >= line.moves.length || idx >= positions.length - 1) {
      message = 'Line complete.';
      messageKind = 'ok';
      render(false);
      timer = window.setTimeout(nextLine, 900);
      return;
    }
    const p = positions[idx];
    if (!isMine(line.side, p)) {
      render(false);
      timer = window.setTimeout(() => { idx++; step(); }, idx === 0 ? 300 : OPPONENT_DELAY);
      return;
    }
    render(true);
  }

  function nextLine() {
    li++;
    message = '';
    messageKind = '';
    if (li >= lines.length) return renderDone();
    startLine();
  }

  function onUserMove(usi: string) {
    const line = current();
    const p = positions[idx];
    const rep = app.store[line.side];
    const accepted = edgesAt(rep, p).map(e => e.usi);
    if (accepted.includes(usi)) {
      const ok = !failedStep && !revealed;
      gradeMove(rep, p, usi, ok);
      app.persist();
      if (ok) correct++; else wrong++;
      const edge = edgesAt(rep, p).find(e => e.usi === usi);
      message = ok ? 'Correct.' : 'Got it. This move will come back soon.';
      if (edge?.note) message += ` Note: ${edge.note}`;
      messageKind = ok ? 'ok' : 'bad';
      if (line.moves[idx] !== usi) {
        line.moves = extend(rep, line.side, [...line.moves.slice(0, idx), usi], !practice, Date.now());
        positions = replay(line.moves);
      }
      failedStep = false;
      revealed = false;
      idx++;
      step();
    } else {
      failedStep = true;
      message = `${moveLabel(p, usi, notation())} is not in your repertoire. Try again.`;
      messageKind = 'bad';
      render(true);
    }
  }

  function reveal() {
    revealed = true;
    const line = current();
    const p = positions[idx];
    const answers = edgesAt(app.store[line.side], p).map(e => moveLabel(p, e.usi, notation()));
    message = `The repertoire move is ${answers.join(' or ')}. Play it to continue.`;
    messageKind = 'bad';
    render(true);
  }

  function render(interactive: boolean) {
    const line = current();
    const p = positions[idx];
    const arrows = revealed ? edgesAt(app.store[line.side], p).map(e => ({ usi: e.usi, brush: 'primary' as const })) : [];
    board.set(p, { orientation: line.side, interactive, lastUsi: line.moves[idx - 1], arrows });
    const history = line.moves.slice(0, idx).map((u, i) => `${sideMark(positions[i].turn)}${esc(moveLabel(positions[i], u, notation()))}`).join(' ');
    const pct = Math.round((li / lines.length) * 100);
    // The opponent just made a common mistake: ask for the punishment, then explain it.
    const asked = interactive && idx > 0 && mistakeAt(positions[idx - 1], line.moves[idx - 1]);
    const answered = !interactive && idx > 1 && !isMine(line.side, positions[idx - 2]) && mistakeAt(positions[idx - 2], line.moves[idx - 2]);
    const mistakeHtml = asked
      ? `<div class="mistake-box"><p class="small"><span class="badge blunder">! Common mistake</span> ${sideMark(positions[idx - 1].turn)}${esc(moveLabel(positions[idx - 1], line.moves[idx - 1], notation()))} is a common mistake by players under 1500. Find the move that punishes it.</p></div>`
      : answered ? mistakeWhy(positions[idx - 2], line.moves[idx - 2], notation()) : '';
    panel.innerHTML = `
      <div class="panel-head"><h2>${esc(title)}</h2><a class="btn small ghost" href="#/">End</a></div>
      <div class="progress" aria-label="Progress"><div style="width:${pct}%"></div></div>
      <p class="muted small">Line ${li + 1} of ${lines.length} · ${correct} correct · ${wrong} missed</p>
      ${openingStrip(line.moves.slice(0, idx))}
      <div class="prompt ${interactive ? 'active' : ''}">
        ${interactive ? `<strong>Your move as ${sideName(line.side)}</strong><span>Play the move from your repertoire.</span>` : `<strong>${sideName(p.turn)} is playing...</strong><span>Watch the line.</span>`}
      </div>
      ${message ? `<div class="feedback ${messageKind}">${esc(message)}</div>` : ''}
      ${mistakeHtml}
      <div class="history">${history || '<span class="muted">Starting position</span>'}</div>
      <div class="controls">
        <button class="btn ghost" data-act="reveal" ${interactive ? '' : 'disabled'}>Show answer</button>
        <button class="btn ghost" data-act="skip">Skip line</button>
      </div>`;
  }

  function renderDone() {
    board.set(positions.at(-1) ?? replay([])[0], { orientation: sides[0], interactive: false });
    const total = correct + wrong;
    panel.innerHTML = `
      <div class="panel-head"><h2>${esc(title)}</h2></div>
      <div class="done">
        <p class="big">Session complete</p>
        <p>${plural(lines.length, 'line')} trained. ${correct} of ${total} moves correct on the first try.</p>
        <div class="controls">
          <a class="btn" href="#/">Back to home</a>
          <a class="btn ghost" href="#/train/${scope}?mode=practice">Practice more</a>
        </div>
      </div>`;
  }

  function renderEmpty() {
    board.set(replay([])[0], { orientation: sides[0], interactive: false });
    const hasMoves = sides.some(s => Object.keys(app.store[s].positions).length);
    panel.innerHTML = `
      <div class="panel-head"><h2>${esc(title)}</h2></div>
      <div class="done">
        ${hasMoves
          ? `<p class="big">Nothing due right now</p><p>Every move is scheduled for later. You can still practice random lines.</p>
             <div class="controls"><a class="btn" href="#/train/${scope}?mode=practice">Practice anyway</a><a class="btn ghost" href="#/">Home</a></div>`
          : `<p class="big">No moves to train yet</p><p>Add lines from the opening library or build your own first.</p>
             <div class="controls"><a class="btn" href="#/library">Open library</a><a class="btn ghost" href="#/build/${sides[0]}">Build</a></div>`}
      </div>`;
  }

  panel.addEventListener('click', e => {
    const act = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'reveal') reveal();
    else if (act === 'skip') { clearTimeout(timer); nextLine(); }
  });

  queueMicrotask(() => (lines.length ? startLine() : renderEmpty()));

  return {
    el,
    destroy() {
      clearTimeout(timer);
      board.destroy();
    },
  };
}
