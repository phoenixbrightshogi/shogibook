// Builds opening statistics from recent professional games on shogidb2.com.
// Game records are not protected by copyright in Japan (Osaka District Court,
// January 2024). Only moves and results are kept, aggregated into move counts;
// no player names or individual games are published.
//
// Run with: node scripts/import-shogidb2.mjs [pagesPerTournament]
// Requests are made one at a time with a pause between them. Downloads are
// cached in scripts/.cache/shogidb2, so a stopped run can be resumed.
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { parseGameText } from '../src/games.ts';
import { OpeningStats, sleep } from './lib/opening-stats.mjs';
import { fetchGame, getPage } from './shogidb2-client.mjs';

const PAGES = Number(process.argv[2] ?? 15); // 20 games per page, newest first
const DELAY_MS = 1200;
const CACHE = new URL('./.cache/shogidb2/', import.meta.url);
const OUT = new URL('../public/data/pro.json', import.meta.url);

// Professional tournaments (men's and women's). Amateur, Edo-period, very
// fast and computer events are left out.
const TOURNAMENTS = [
  '名人戦', '順位戦', '竜王戦', '王位戦', '王座戦', '棋王戦', '王将戦', '棋聖戦', '叡王戦',
  '朝日杯将棋オープン戦', '銀河戦', 'NHK杯', '新人王戦', '将棋日本シリーズ', '全日本プロトーナメント',
  '女流名人戦', '女流王位戦', '女流王将戦', '女流王座戦', 'マイナビ女子オープン', '倉敷藤花戦', '清麗戦', '女流順位戦',
];

async function cached(name, load) {
  const file = new URL(name, CACHE);
  if (existsSync(file)) return JSON.parse(await readFile(file, 'utf8'));
  await sleep(DELAY_MS);
  const value = await load();
  await writeFile(file, JSON.stringify(value));
  return value;
}

/** Game ids on one listing page, skipping handicap games. */
function listGames(html) {
  const out = [];
  const re = /<a href="\/games\/([0-9a-f]+)">([\s\S]*?)<\/a>/g;
  for (const [, id, body] of html.matchAll(re)) {
    const handicap = body.match(/Handicap:\s*([^<\s]+)/)?.[1];
    if (handicap && handicap !== '平手') continue;
    out.push(id);
  }
  return [...new Set(out)];
}

async function main() {
  await mkdir(CACHE, { recursive: true });
  const ids = new Set();
  for (const t of TOURNAMENTS) {
    for (let page = 1; page <= PAGES; page++) {
      const list = await cached(`list-${encodeURIComponent(t)}-${page}.json`, async () =>
        listGames((await getPage(`/tournament/${encodeURIComponent(t)}?q=&page=${page}`)).html));
      if (!list.length) break;
      list.forEach(id => ids.add(id));
    }
    console.log(`${t}: ${ids.size} games listed so far`);
  }

  const stats = new OpeningStats(30, 3);
  let n = 0, failed = 0;
  for (const id of ids) {
    n++;
    try {
      const g = await cached(`game-${id}.json`, () => fetchGame(id));
      const text = `V2.2\nPI\n+\n${g.moves.join('\n')}\n`;
      const parsed = parseGameText(text, 'g.csa').games[0];
      if (!parsed) { failed++; continue; }
      const winner = g.result === 'sente_win' ? 'sente' : g.result === 'gote_win' ? 'gote' : g.result === 'draw' ? 'draw' : undefined;
      stats.add(parsed.moves, winner);
    } catch (e) {
      failed++;
      console.log(`  skipped: ${e.message}`);
    }
    if (n % 100 === 0) console.log(`  ${n} of ${ids.size} games read`);
  }
  const { positions, bytes } = await stats.write(OUT, { source: 'shogidb2.com professional games', built: new Date().toISOString().slice(0, 10) });
  console.log(`Wrote ${stats.games} games, ${positions} positions, ${(bytes / 1024).toFixed(0)} KB. ${failed} games skipped.`);
}

main().catch(e => { console.error(e); process.exit(1); });
