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
import { explorerView } from './views/explorer';
import { reviewView } from './views/review';
import { homeView } from './views/home';
import { libraryView, openingView } from './views/library';
import { settingsView } from './views/settings';
import { trainView } from './views/train';

const root = document.getElementById('app')!;
root.innerHTML = `
  <header class="topbar">
    <a class="brand" href="#/"><img src="./favicon.svg" alt="" width="24" height="24"><span>Shogibook</span></a>
    <nav>
      <a href="#/" data-nav="home">Home</a>
      <a href="#/build/sente" data-nav="build">Build</a>
      <a href="#/train/all" data-nav="train">Train</a>
      <a href="#/castles" data-nav="castles">Castles</a>
      <a href="#/review" data-nav="review">Review</a>
      <a href="#/library" data-nav="library">Library</a>
      <a href="#/explorer" data-nav="explorer">Explorer</a>
      <a href="#/settings" data-nav="settings">Settings</a>
    </nav>
    <button class="piece-toggle" title="Switch piece set">Kanji</button>
  </header>
  <main id="view"></main>`;

const viewRoot = document.getElementById('view')!;
const pieceToggle = root.querySelector<HTMLButtonElement>('.piece-toggle')!;
let current: View | undefined;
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
    pieceToggle.textContent = p === 'intl' ? 'Kanji pieces' : 'International pieces';
  },
};

pieceToggle.addEventListener('click', () => {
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
      break;
    case 'castles':
      view = castlesView(app, parseSide(params.get('side') ?? undefined) ?? 'sente', params.get('c') ?? undefined);
      break;
    case 'review':
      view = reviewView(app);
      break;
    case 'explorer':
      view = explorerView(app, lineFrom(params), params.get('db'));
      break;
    case 'settings':
      view = settingsView(app);
      break;
    default:
      nav = 'home';
      view = homeView(app);
  }
  current = view;
  viewRoot.replaceChildren(view.el);
  root.querySelectorAll<HTMLElement>('nav a').forEach(a => a.classList.toggle('on', a.dataset.nav === nav));
  window.scrollTo(0, 0);
}

app.applySettings();
window.addEventListener('hashchange', route);
loadExplorer().finally(route);
// Built-in pro and engine statistics load in the background.
loadAllDbs();
