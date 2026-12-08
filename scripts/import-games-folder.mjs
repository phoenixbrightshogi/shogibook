// Builds opening statistics from a folder of KIF or CSA files, for example
// public amateur games, and writes public/data/<name>.json. The site shows
// the "Amateur games" source as soon as public/data/amateur.json exists.
// Only aggregated move counts are written: no player names or single games.
//
// Run with: node scripts/import-games-folder.mjs <folder> [name] [minGames]
//   name defaults to "amateur"; minGames (default 3) hides rarer moves.
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { decodeGameFile, parseGameText } from '../src/games.ts';
import { OpeningStats } from './lib/opening-stats.mjs';

const [folder, name = 'amateur', min = '3'] = process.argv.slice(2);
if (!folder) {
  console.log('Usage: node scripts/import-games-folder.mjs <folder> [name] [minGames]');
  process.exit(1);
}

async function* files(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* files(p);
    else if (/\.(kif|kifu|csa)$/i.test(e.name)) yield p;
  }
}

const stats = new OpeningStats(30, Number(min));
let read = 0, skipped = 0, failed = 0;
for await (const f of files(folder)) {
  const buf = await readFile(f);
  const r = parseGameText(decodeGameFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)), f);
  skipped += r.skipped;
  failed += r.failed;
  for (const g of r.games) { stats.add(g.moves, g.winner); read++; }
}
const out = new URL(`../public/data/${name}.json`, import.meta.url);
const { positions, bytes } = await stats.write(out, { source: `Games from ${name}`, built: new Date().toISOString().slice(0, 10) });
console.log(`Read ${read} games (${skipped} handicap skipped, ${failed} unreadable). Wrote ${stats.games} unique games, ${positions} positions, ${(bytes / 1024).toFixed(0)} KB to public/data/${name}.json.`);
