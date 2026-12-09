import 'shogiground/styles/core.css';
import 'shogiground/styles/themes/wood.css';
import './styles/pieces-intl.css';
import './styles/pieces-kanji.css';
import './styles/app.css';

import { parseSide, type App, type Route, type View } from './app';
import { load, save } from './storage';
import { toast } from './ui';
import { loadAllDbs } from './databases';
import { loadExplorer } from './explorer';
import { buildView } from './views/build';
import { castlesView } from './views/castles';
import { setupView } from './views/setup';
import type { Strategy } from './castleStats';
import { explorerView } from './views/explorer';
import { reviewView } from './views/review';
import { homeView, repView } from './views/home';
import { Board } from './board';
import { startPos } from './shogi';
import { icon } from './ui';
import { libraryView, openingView } from './views/library';
import { settingsView } from './views/settings';
import { trainView } from './views/train';

const root = document.getElementById('app')!;
root.innerHTML = '<main id="view"></main>';

const viewRoot = document.getElementById('view')!;
let current: View | undefined;
let staticBoard: Board | undefined;

const NAV: [string, string, string][] = [
  ['build', '#/build/sente', 'Build'],
  ['train', '#/train/all', 'Practice'],
  ['castles', '#/castles', 'Castles'],
  ['review', '#/review', 'Review'],
  ['library', '#/library', 'Library'],
  ['explorer', '#/explorer', 'Explorer'],
  ['settings', '#/settings', 'Settings'],
];

function sidebarHead(nav: string, back: string | undefined): string {
  const pieces = app.store.settings.pieces === 'intl' ? 'Kanji pieces' : 'International pieces';
  return `<div class="sb-head">
      <a class="sb-brand" href="#/" title="Go to the home page" aria-label="Shogibook home page"><img src="./favicon.svg" alt="" width="20" height="20"><span>Shogibook</span></a>
      <nav class="sb-links">${NAV.map(([k, h, l]) => `<a href="${h}" class="${k === nav ? 'on' : ''}">${l}</a>`).join('')}<button data-toggle-pieces>${pieces}</button></nav>
    </div>
    ${back ? `<a class="sb-back" href="${back}">${icon('back')}Back</a>` : ''}`;
}

/** Puts every screen in the same frame: board on the left, sidebar on the right. */
function mount(view: View, nav: string, back: string | undefined) {
  staticBoard?.destroy();
  staticBoard = undefined;
  let layout = view.el;
  if (!layout.classList.contains('layout')) {
    layout = document.createElement('div');
    layout.className = 'layout';
    const col = document.createElement('section');
    col.className = 'board-col';
    staticBoard = new Board({ onMove: () => undefined });
    col.append(staticBoard.el);
    const panel = document.createElement('div');
    panel.className = 'panel';
    panel.append(view.el);
    layout.append(col, panel);
    const b = staticBoard;
    queueMicrotask(() => b.set(startPos(), { orientation: 'sente', interactive: false }));
  }
  const panel = layout.querySelector<HTMLElement>(':scope > .panel')!;
  const sidebar = document.createElement('aside');
  sidebar.className = 'sidebar';
  panel.replaceWith(sidebar);
  const head = document.createElement('div');
  head.className = 'sb-head-wrap';
  head.innerHTML = sidebarHead(nav, back);
  sidebar.append(head, panel);
  viewRoot.replaceChildren(layout);
}
let warned = false;

const app: App = {
  store: load(),
  persist() {
    if (!save(app.store) && !warned) {
      warned = true;
      toast('Could not save. Your browser may be blocking storage for this site.');
    }
  },
  go(hash) { location.hash = hash; },
  applySettings() {
    const p = app.store.settings.pieces;
    document.body.classList.toggle('pieces-intl', p === 'intl');
    document.body.classList.toggle('pieces-kanji', p === 'kanji');
    document.querySelectorAll('[data-toggle-pieces]').forEach(b => { b.textContent = p === 'intl' ? 'Kanji pieces' : 'International pieces'; });
  },
};

document.addEventListener('click', e => {
  // Already home: the logo scrolls back to the top instead of doing nothing.
  if ((e.target as HTMLElement).closest('.sb-brand') && (location.hash === '' || location.hash === '#/')) {
    e.preventDefault();
    document.querySelector('.sidebar')?.scrollTo({ top: 0, behavior: 'smooth' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  if (!(e.target as HTMLElement).closest('[data-toggle-pieces]')) return;
  app.store.settings.pieces = app.store.settings.pieces === 'intl' ? 'kanji' : 'intl';
  app.persist();
  app.applySettings();
});

function parseRoute(): Route {
  const [path, query] = location.hash.replace(/^#\/?/, '').split('?');
  return { parts: path.split('/').filter(Boolean), params: new URLSearchParams(query ?? '') };
}

function lineFrom(params: URLSearchParams): string[] {
  return (params.get('line') ?? '').split(',').filter(Boolean);
}

function route() {
  const { parts, params } = parseRoute();
  current?.destroy?.();
  let view: View;
  let nav = parts[0] ?? 'home';
  let back: string | undefined = '#/';
  switch (parts[0]) {
    case 'build':
      view = buildView(app, parseSide(parts[1]) ?? 'sente', lineFrom(params));
      break;
    case 'train': {
      const side = parseSide(parts[1]);
      view = trainView(app, side ? [side] : ['sente', 'gote'], params.get('mode') === 'practice');
      break;
    }
    case 'library':
      view = parts[1] ? openingView(app, parts[1]) : libraryView(app);
      if (parts[1]) back = '#/library';
      break;
    case 'castles':
      view = castlesView(app, parseSide(params.get('side') ?? undefined) ?? 'sente', params.get('c') ?? undefined,
        { castle: params.get('vs') ?? undefined, strategy: (params.get('vss') ?? undefined) as Strategy | undefined }, params.get('tab') === 'pick' ? 'pick' : 'build');
      break;
    case 'review':
      view = reviewView(app);
      break;
    case 'explorer':
      view = explorerView(app, lineFrom(params), params.get('db'));
      break;
    case 'setup':
      view = setupView(app);
      break;
    case 'settings':
      view = settingsView(app);
      break;
    case 'rep': {
      const side = parseSide(parts[1]) ?? 'sente';
      view = repView(app, side);
      nav = 'build';
      break;
    }
    default:
      nav = 'home';
      back = undefined;
      view = homeView(app);
  }
  if ((parts[0] === 'build' || parts[0] === 'train') && parseSide(parts[1])) back = `#/rep/${parts[1]}`;
  current = view;
  mount(view, nav, back);
  app.applySettings();
  window.scrollTo(0, 0);
}

app.applySettings();
window.addEventListener('hashchange', route);
loadExplorer().finally(route);
// Built-in pro and engine statistics load in the background.
loadAllDbs();
