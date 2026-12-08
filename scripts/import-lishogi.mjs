// Builds opening statistics from recent rated games on lishogi.org, using the
// public API (https://lishogi.org/api#tag/Games), and writes
// public/data/lishogi.json. Run by .github/workflows/update-lishogi.yml every
// week, or by hand:
//
//   node scripts/import-lishogi.mjs [players=200] [days=365] [perPlayer=300] [minRating=1500]
//
// Players are the top of the lishogi leaderboard for standard shogi. For each
// one, their rated standard games from the past `days` are read (at most
// `perPlayer`). Games where either player is rated under `minRating` are
// skipped. Requests go one at a time, and after a 429 answer the script waits
// a full minute, as the API asks. Only move counts and results are written.
import { OpeningStats, sleep } from './lib/opening-stats.mjs';
import { streamUserGames, usable, winnerOf } from '../src/lishogi.ts';

const [nPlayers = '200', days = '365', perPlayer = '300', minRating = '1500'] = process.argv.slice(2);
const since = Date.now() - Number(days) * 86400000;
const UA = { 'User-Agent': 'Shogibook opening statistics (https://github.com/phoenixbrightshogi/shogibook)' };

async function topPlayers(n) {
  const res = await fetch(`https://lishogi.org/player/top/${Math.min(200, n)}/realTime`, {
    headers: { Accept: 'application/vnd.lishogi.v3+json', ...UA },
  });
  if (!res.ok) throw new Error(`Leaderboard: HTTP ${res.status}`);
  return (await res.json()).users.map(u => u.id);
}

const stats = new OpeningStats(30, 3);
const seen = new Set();
let read = 0, kept = 0;
const players = await topPlayers(Number(nPlayers));
console.log(`${players.length} players from the leaderboard.`);

for (let i = 0; i < players.length; i++) {
  const name = players[i];
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const before = kept;
      await streamUserGames(name, { since, max: Number(perPlayer), rated: true }, g => {
        read++;
        if (seen.has(g.id) || !usable(g)) return;
        seen.add(g.id);
        const r1 = g.players.sente.rating ?? 0, r2 = g.players.gote.rating ?? 0;
        if (Math.min(r1, r2) < Number(minRating)) return;
        if (stats.add(g.moves.split(' '), winnerOf(g))) kept++;
      });
      console.log(`  ${i + 1}/${players.length} ${name}: +${kept - before} games (${kept} total)`);
      break;
    } catch (e) {
      if (e.status === 429) { console.log('  Rate limited, waiting a minute.'); await sleep(61000); continue; }
      console.log(`  ${name}: ${e.message}`);
      break;
    }
  }
  await sleep(1000);
}

const out = new URL('../public/data/lishogi.json', import.meta.url);
const { positions, bytes } = await stats.write(out, {
  source: `Rated lishogi games, both players ${minRating}+, from ${players.length} top players over ${days} days`,
  built: new Date().toISOString().slice(0, 10),
});
console.log(`Read ${read} games, kept ${stats.games}. Wrote ${positions} positions, ${(bytes / 1024).toFixed(0)} KB to public/data/lishogi.json.`);
if (stats.games < 100) { console.log('Too few games; something went wrong.'); process.exit(1); }
