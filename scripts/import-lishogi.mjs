// Builds opening statistics from recent rated games on lishogi.org, using the
// public API (https://lishogi.org/api#tag/Games). Writes two files:
//
//   public/data/lishogi.json       games where both players are rated 1500+
//   public/data/lishogi-club.json  games where both players are rated under 1500
//
// Run by .github/workflows/update-lishogi.yml every week, or by hand:
//
//   node scripts/import-lishogi.mjs [players=200] [days=365] [perPlayer=300] [minRating=1500] [clubPlayers=400]
//
// Strong games come from the top of the standard leaderboard. Club games are
// found in recent arena tournaments and by following opponents: every player
// under 1500 met along the way is queued (and players up to 1800, as stepping
// stones to reach more of them) and picked at random until `clubPlayers` players have been read.
// Players with a provisional rating are not counted as under 1500.
// Requests go one at a time, and after a 429 answer the script waits a full
// minute, as the API asks. Only move counts and results are written.
import { OpeningStats, sleep } from './lib/opening-stats.mjs';
import { streamTournamentGames, streamUserGames, usable, winnerOf } from '../src/lishogi.ts';

const [nPlayers = '200', days = '365', perPlayer = '300', minRating = '1500', clubPlayers = '400'] = process.argv.slice(2);
const MIN = Number(minRating);
const since = Date.now() - Number(days) * 86400000;
const UA = { 'User-Agent': 'Shogibook opening statistics (https://github.com/phoenixbrightshogi/shogibook)' };

async function topPlayers(n) {
  const res = await fetch(`https://lishogi.org/player/top/${Math.min(200, n)}/realTime`, {
    headers: { Accept: 'application/vnd.lishogi.v3+json', ...UA },
  });
  if (!res.ok) throw new Error(`Leaderboard: HTTP ${res.status}`);
  return (await res.json()).users.map(u => u.id);
}

const strong = new OpeningStats(30, 3);
const club = new OpeningStats(30, 3);
const seen = new Set();
/** Players we could read next (under the line, or a little above it as stepping stones): id -> rating. */
const clubQueue = new Map();
const visited = new Set();
const STEP = MIN + 300;
let read = 0;

const rating = p => (p.provisional ? undefined : p.rating);

function take(g) {
  read++;
  if (seen.has(g.id) || !usable(g)) return;
  seen.add(g.id);
  const { sente, gote } = g.players;
  for (const p of [sente, gote]) {
    const r = rating(p);
    if (p.user && r !== undefined && r < STEP && !visited.has(p.user.id)) clubQueue.set(p.user.id, r);
  }
  const r1 = rating(sente), r2 = rating(gote);
  if (r1 === undefined || r2 === undefined) return;
  const moves = g.moves.split(' ');
  if (r1 >= MIN && r2 >= MIN) strong.add(moves, winnerOf(g));
  else if (r1 < MIN && r2 < MIN) club.add(moves, winnerOf(g));
}

async function readPlayer(name, max, label) {
  visited.add(name.toLowerCase());
  await withRetry(`${label} ${name}`, () => streamUserGames(name, { since, max, rated: true }, take));
}

async function withRetry(label, fn) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const a = strong.games, b = club.games;
      await fn();
      console.log(`  ${label}: +${strong.games - a} strong, +${club.games - b} club`);
      break;
    } catch (e) {
      if (e.status === 429) { console.log('  Rate limited, waiting a minute.'); await sleep(61000); continue; }
      console.log(`  ${label}: ${e.message}`);
      break;
    }
  }
  await sleep(1000);
}

const players = await topPlayers(Number(nPlayers));
console.log(`${players.length} players from the leaderboard.`);
for (let i = 0; i < players.length; i++) await readPlayer(players[i], Number(perPlayer), `${i + 1}/${players.length}`);

// Arena tournaments mix every rating, so they are a good place to meet
// players under the line.
const tours = await fetch('https://lishogi.org/api/tournament', { headers: UA }).then(r => r.json()).catch(() => ({}));
const finished = Object.values(tours).flat()
  .filter(t => t && t.status >= 20 && (!t.variant || t.variant.key === 'standard') && t.nbPlayers > 1)
  .slice(0, 30);
console.log(`Reading ${finished.length} running or finished tournaments.`);
for (const t of finished) await withRetry(`tournament ${t.fullName}`, () => streamTournamentGames(t.id, take));

console.log(`Following players under ${MIN} (${clubQueue.size} found so far).`);
for (let i = 0; i < Number(clubPlayers) && clubQueue.size; i++) {
  // Prefer a random player under the line, which spreads the sample across the
  // whole range; with none queued, step down through the lowest-rated one.
  const q = [...clubQueue];
  const under = q.filter(([, r]) => r < MIN);
  const [name] = under.length ? under[Math.floor(Math.random() * under.length)] : q.sort((x, y) => x[1] - y[1])[0];
  clubQueue.delete(name);
  if (visited.has(name)) { i--; continue; }
  await readPlayer(name, 200, `club ${i + 1}/${clubPlayers}`);
}

const built = new Date().toISOString().slice(0, 10);
const a = await strong.write(new URL('../public/data/lishogi.json', import.meta.url), {
  source: `Rated lishogi games, both players ${MIN}+, from ${players.length} top players over ${days} days`, built,
});
const b = await club.write(new URL('../public/data/lishogi-club.json', import.meta.url), {
  source: `Rated lishogi games, both players under ${MIN}, over ${days} days`, built,
});
console.log(`Read ${read} games. Strong: ${strong.games} games, ${a.positions} positions, ${(a.bytes / 1024).toFixed(0)} KB. Club: ${club.games} games, ${b.positions} positions, ${(b.bytes / 1024).toFixed(0)} KB.`);
if (strong.games < 100 || club.games < 100) { console.log('Too few games; something went wrong.'); process.exit(1); }
