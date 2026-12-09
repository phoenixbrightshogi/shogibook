import { lineParam, SIDES, sideMark, sideName, type App, type View } from '../app';
import type { Side } from '../board';
import { findGaps, type Gap } from '../coverage';
import { storedGames } from '../explorer';
import { stats } from '../repertoire';
import { moveLabel, type Notation } from '../shogi';
import { esc, icon, plural } from '../ui';

const chev = `<span class="chev">${icon('forward')}</span>`;

function gapText(g: Gap, notation: Notation): string {
  if (g.kind === 'noreply') return 'Your line stops after the opponent\'s move';
  const move = esc(moveLabel(g.pos, g.usi!, notation));
  if (g.kind === 'games') return `No answer to ${move}, played in ${Math.round((g.share ?? 0) * 100)}% of your games here`;
  return `No answer to ${move}${g.openings?.length ? ` (${esc(g.openings[0].name)})` : ''}`;
}

/** The home screen: both repertoires, then everything else, as sidebar rows. */
export function homeView(app: App): View {
  const el = document.createElement('div');
  el.className = 'page';
  const data = SIDES.map(side => ({ side, s: stats(app.store[side], side) }));
  const totalDue = data.reduce((n, d) => n + d.s.due + d.s.fresh, 0);
  const totalMoves = data.reduce((n, d) => n + d.s.myMoves, 0);
  const games = storedGames().length;

  el.innerHTML = `
    <section class="hero">
      <h1>${totalMoves ? 'Your repertoire' : 'Set up your Shogibook'}</h1>
      <p>${totalMoves
        ? totalDue ? `You have ${plural(totalDue, 'move')} to practice.` : 'You are all caught up. Practice anyway, or keep building.'
        : 'Choose your opening moves for Sente and Gote, then practice them until they are automatic. Start with the opening library or play moves on the board.'}</p>
    </section>
    <div class="sb-list">
      ${data.map(({ side, s }) => {
        const due = s.due + s.fresh;
        const learned = s.myMoves ? Math.round(((s.myMoves - due) / s.myMoves) * 100) : 0;
        return `<a class="sb-item" href="#/rep/${side}">
          <span class="side-badge ${side}">${sideMark(side)}</span>
          <span class="grow">
            <span class="title">${sideName(side)} repertoire</span>
            <span class="desc">${s.myMoves ? `${plural(s.myMoves, 'move')} · ${plural(s.theirMoves, 'reply', 'replies')} covered` : 'Empty. Click to start building.'}</span>
            ${s.myMoves ? `<span class="rep-bar"><div style="width:${learned}%"></div></span>` : ''}
          </span>
          <span class="right">${due ? `<span class="due">${due} due</span>` : ''}</span>${chev}
        </a>`;
      }).join('')}
    </div>
    <div class="sb-actions">
      ${totalMoves
        ? `<a class="sb-action primary" href="#/train/all">${totalDue ? `Practice ${plural(totalDue, 'due move')}` : 'Practice all moves'}<span>${icon('forward')}</span></a>`
        : `<a class="sb-action primary" href="#/setup">Set up your Shogibook: 4 quick questions<span>${icon('forward')}</span></a>
           <a class="sb-action" href="#/library">Or start from the opening library<span>${icon('forward')}</span></a>`}
    </div>
    <div class="sb-label">More</div>
    <div class="sb-list">
      <a class="sb-item" href="#/castles"><span class="grow"><span class="title">Castle trainer</span><span class="desc">Build 27 castles from the starting position, as Sente or Gote</span></span>${chev}</a>
      <a class="sb-item" href="#/review"><span class="grow"><span class="title">Review your games</span><span class="desc">${games ? `${plural(games, 'game')} imported. See where you left your repertoire and fix opening mistakes.` : 'Import your lishogi games or KIF files and find your opening mistakes'}</span></span>${chev}</a>
      <a class="sb-item" href="#/library"><span class="grow"><span class="title">Opening library</span><span class="desc">Common openings, traps and the Senpouzukan lines</span></span>${chev}</a>
      <a class="sb-item" href="#/explorer"><span class="grow"><span class="title">Opening explorer</span><span class="desc">What pros, engines and lishogi players play in each position</span></span>${chev}</a>
      <a class="sb-item" href="#/settings"><span class="grow"><span class="title">Settings</span><span class="desc">Pieces, notation, your rating and backups</span></span>${chev}</a>
    </div>`;
  return { el };
}

/** One side's repertoire: build, practice, and the gaps to fill. */
export function repView(app: App, side: Side): View {
  const el = document.createElement('div');
  el.className = 'page';
  const s = stats(app.store[side], side);
  const due = s.due + s.fresh;
  const gaps = findGaps(app.store[side], side);
  const notation = app.store.settings.notation;

  el.innerHTML = `
    <section class="hero">
      <h1>${sideMark(side)} ${sideName(side)} repertoire</h1>
      <p>${s.myMoves ? `${plural(s.myMoves, 'move')} of yours and ${plural(s.theirMoves, 'opponent reply', 'opponent replies')} covered.` : `You play ${side === 'sente' ? 'first' : 'second'}. Add your first moves to get started.`}</p>
    </section>
    <div class="sb-actions">
      <a class="sb-action ${due ? '' : 'primary'}" href="#/build/${side}">${s.myMoves ? 'Browse and add moves' : 'Add your first moves'}<span>${icon('forward')}</span></a>
      ${s.myMoves ? `<a class="sb-action ${due ? 'primary' : ''}" href="#/train/${side}">${due ? `Practice ${plural(due, 'due move')}` : 'Nothing due. Practice anyway'}<span>${icon('forward')}</span></a>
      <a class="sb-action" href="#/train/${side}?mode=practice">Practice random lines<span>${icon('forward')}</span></a>` : ''}
    </div>
    ${gaps.length ? `<div class="sb-label"><span>Gaps to fill</span><span>${gaps.length}</span></div>
    <div class="sb-list">
      ${gaps.slice(0, 12).map(g => {
        const target = g.usi ? [...g.path, g.usi] : g.path;
        return `<a class="sb-item" href="#/build/${side}${lineParam(target)}"><span class="grow">
          <span class="title">${gapText(g, notation)}</span>
          <span class="desc">${g.path.length ? `After ${plural(g.path.length, 'move')}` : 'At the start'}</span>
        </span>${chev}</a>`;
      }).join('')}
    </div>` : ''}`;
  return { el };
}
