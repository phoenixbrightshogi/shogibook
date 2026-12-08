// Minimal client for reading one game from shogidb2.com.
// Game pages are Phoenix LiveView pages: the moves are not in the HTML, so this
// loads the page, joins its LiveView channel over a websocket, and sends the
// same "csa" event as the page's CSA export button. The reply holds the moves.
const ORIGIN = 'https://shogidb2.com';
const UA = 'Shogibook opening statistics (non-commercial, open source)';

function attr(html, name) {
  return html.match(new RegExp(`${name}="([^"]*)"`))?.[1];
}

/** Fetches an HTML page and returns its text and session cookie. */
export async function getPage(path) {
  const res = await fetch(ORIGIN + path, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  const cookie = (res.headers.getSetCookie?.() ?? []).map(c => c.split(';')[0]).join('; ');
  return { html: await res.text(), cookie };
}

/** Returns { title, strategy, result, moves: ['+7776FU', ...] } for a game id. */
export async function fetchGame(id, timeoutMs = 15000) {
  const { html, cookie } = await getPage(`/games/${id}`);
  const csrf = attr(html, 'name="csrf-token" content');
  const main = html.match(/<div[^>]*data-phx-main[^>]*>/)?.[0] ?? html.match(/<div[^>]*data-phx-session[^>]*>/)?.[0];
  if (!csrf || !main) throw new Error(`${id}: no LiveView session on the page`);
  const phxId = attr(main, 'id');
  const session = attr(main, 'data-phx-session');
  const stat = attr(main, 'data-phx-static');
  const url = `wss://shogidb2.com/live/websocket?_csrf_token=${encodeURIComponent(csrf)}&vsn=2.0.0`;

  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { headers: { Cookie: cookie, 'User-Agent': UA, Origin: ORIGIN } });
    const topic = `lv:${phxId}`;
    const timer = setTimeout(() => { ws.close(); reject(new Error(`${id}: timed out`)); }, timeoutMs);
    const done = (fn, v) => { clearTimeout(timer); try { ws.close(); } catch {} fn(v); };
    ws.addEventListener('open', () => {
      ws.send(JSON.stringify(['1', '1', topic, 'phx_join', {
        url: `${ORIGIN}/games/${id}`, params: { _csrf_token: csrf, _mounts: 0 }, session, static: stat,
      }]));
    });
    ws.addEventListener('message', e => {
      const [, ref, , event, payload] = JSON.parse(String(e.data));
      if (event !== 'phx_reply') return;
      if (payload.status !== 'ok') return done(reject, new Error(`${id}: ${JSON.stringify(payload.response).slice(0, 200)}`));
      if (ref === '1') {
        ws.send(JSON.stringify(['1', '2', topic, 'event', { type: 'click', event: 'csa', value: {} }]));
      } else if (ref === '2') {
        const ev = payload.response?.diff?.e?.find(x => x[0] === 'csa');
        const d = ev?.[1]?.data;
        if (!d) return done(reject, new Error(`${id}: no game data in reply`));
        done(resolve, {
          title: d.title, strategy: d.strategy, result: d.result,
          moves: (d.moves ?? []).sort((a, b) => a.num - b.num).map(m => m.csa),
        });
      }
    });
    ws.addEventListener('error', () => done(reject, new Error(`${id}: websocket error`)));
  });
}
