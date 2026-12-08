// Builds opening statistics from strong engine games on Floodgate
// (https://wdoor.c.u-tokyo.ac.jp/shogi/), which publishes every game as a CSA
// file. Only games where both engines are rated at least MIN_RATE are read.
//
// Run with: node scripts/import-floodgate.mjs [days] [minRate]
// Downloads are cached in scripts/.cache/floodgate.
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { parseGameText } from '../src/games.ts';
import { OpeningStats, sleep } from './lib/opening-stats.mjs';

const DAYS = Number(process.argv[2] ?? 180);
const MIN_RATE = Number(process.argv[3] ?? 3800);
const BASE = 'https://wdoor.c.u-tokyo.ac.jp/shogi/x/';
const DELAY_MS = 250;
const PARALLEL = 4;
const CACHE = new URL('./.cache/floodgate/', import.meta.url);
const OUT = new URL('../public/data/engine.json', import.meta.url);
const UA = 'Shogibook opening statistics (non-commercial, open source)';

async function get(path, { cache = true } = {}) {
  const file = new URL(path.replace(/[^\w.+-]/g, '_'), CACHE);
  if (cache && existsSync(file)) return readFile(file, 'utf8');
  await sleep(DELAY_MS);
  const res = await fetch(BASE + path, { headers: { 'User-Agent': UA } });
  if (res.status === 404) return '';
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  const text = await res.text();
  if (cache) await writeFile(file, text);
  return text;
}

async function main() {
  await mkdir(CACHE, { recursive: true });
  const ratings = await get('players-floodgate.html', { cache: false });
  const strong = new Set();
  for (const [, name, rate] of ratings.matchAll(/<td class="name"><a[^>]*>([^<]+)<\/a><\/td>\s*<td class="rate">(-?\d+)<\/td>/g)) {
    if (Number(rate) >= MIN_RATE) strong.add(name);
  }
  console.log(`${strong.size} engines rated ${MIN_RATE} or more`);

  const stats = new OpeningStats(30, 5);
  let files = 0;
  const today = new Date();
  for (let d = 1; d <= DAYS; d++) {
    const day = new Date(today.getTime() - d * 86400000);
    const dir = `${day.getUTCFullYear()}/${String(day.getUTCMonth() + 1).padStart(2, '0')}/${String(day.getUTCDate()).padStart(2, '0')}/`;
    const listing = await get(dir);
    const names = [...new Set([...listing.matchAll(/href="([^"]+\.csa)"/g)].map(m => m[1].split('/').pop()))];
    const picked = names.filter(f => {
      const parts = f.replace(/\.csa$/, '').split('+');
      // wdoor+floodgate-300-10F+BLACK+WHITE+timestamp
      return parts.length === 5 && parts[1].startsWith('floodgate') && strong.has(parts[2]) && strong.has(parts[3]);
    });
    // A few downloads at a time; each worker still pauses between requests.
    const queue = [...picked];
    const texts = [];
    await Promise.all(Array.from({ length: PARALLEL }, async () => {
      for (let f = queue.shift(); f; f = queue.shift()) {
        try { texts.push([f, await get(dir + f)]); } catch (e) { console.log(`  skipped ${f}: ${e.message}`); }
      }
    }));
    texts.sort((a, b) => a[0].localeCompare(b[0]));
    for (const [f, text] of texts) {
      const g = parseGameText(text, f).games[0];
      if (g) { stats.add(g.moves, g.winner); files++; }
    }
    if (d % 10 === 0) console.log(`  ${d} of ${DAYS} days, ${stats.games} games`);
  }
  const { positions, bytes } = await stats.write(OUT, { source: `Floodgate engine games, both engines rated ${MIN_RATE}+`, built: new Date().toISOString().slice(0, 10) });
  console.log(`Wrote ${stats.games} games, ${positions} positions, ${(bytes / 1024).toFixed(0)} KB.`);
}

main().catch(e => { console.error(e); process.exit(1); });
