// Extends each library opening by one move for each side and finds its plan:
// the engine's best line for the next few moves, used to draw attack arrows.
// Professional moves are preferred for the extension when pro.json has them.
// Writes the results into src/openings-data.ts (moves and plan fields).
//   node scripts/extend-openings.mjs [movetimeMs=4000]
import { readFile, writeFile } from 'node:fs/promises';
import { OPENINGS } from '../src/openings-data.ts';
import { play, posKey, replay } from '../src/shogi.ts';
import { NodeEngine } from './lib/engine.mjs';

const MS = Number(process.argv[2] ?? 4000);
const FILE = new URL('../src/openings-data.ts', import.meta.url);
const pro = JSON.parse(await readFile(new URL('../public/data/pro.json', import.meta.url), 'utf8')).tree;
const engine = await NodeEngine.start();
let src = await readFile(FILE, 'utf8');

for (const o of OPENINGS) {
  if (o.plan) { console.log(`${o.id}: already has a plan, skipped`); continue; }
  const line = o.moves.split(' ');
  const extra = [];
  for (let i = 0; i < 2; i++) {
    const pos = replay([...line, ...extra]).at(-1);
    const node = pro[posKey(pos)];
    const top = node && Object.entries(node).sort((a, b) => b[1][0] - a[1][0])[0];
    const usi = top && top[1][0] >= 8 ? top[0] : (await engine.analyse([...line, ...extra], MS)).best;
    if (!usi || !play(pos, usi)) break;
    extra.push(usi);
  }
  const { pv } = await engine.analyse([...line, ...extra], MS);
  const plan = pv.slice(0, 6);
  console.log(`${o.id}: +${extra.join(' ')} | plan ${plan.join(' ')}`);
  const from = `moves: '${o.moves}'`;
  if (!src.includes(from)) { console.log(`  could not find the moves of ${o.id}`); continue; }
  src = src.replace(from, `moves: '${[...line, ...extra].join(' ')}', plan: '${plan.join(' ')}'`);
}
engine.quit();
await writeFile(FILE, src);
