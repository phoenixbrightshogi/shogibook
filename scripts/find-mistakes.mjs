// Finds common opening mistakes: moves that players under 1500 on lishogi
// play often, but that the engine says lose ground. For each one it saves the
// engine's punishing line and what it wins, so the site can say why the move
// is a mistake. Reads public/data/lishogi-club.json (and the stronger
// databases, to name the move strong players choose instead) and writes
// public/data/mistakes.json.
//
// Run after scripts/import-lishogi.mjs:
//   node scripts/find-mistakes.mjs [movetime=400] [maxChecks=2500]
import { readFile, writeFile } from 'node:fs/promises';
import { NodeEngine } from './lib/engine.mjs';
import { parseSquareName } from 'shogiops/util';
import { play, posKey, startPos } from '../src/shogi.ts';
import { TRAP_LINES } from '../src/studies-data.ts';

const [movetime = '400', maxChecks = '2500'] = process.argv.slice(2);
const MAX_PLY = 24;
const MIN_POS_GAMES = 20;
const MIN_MOVE_GAMES = 6;
const MIN_SHARE = 0.08;
const MISTAKE = 200;

const load = async name => {
  try { return JSON.parse(await readFile(new URL(`../public/data/${name}.json`, import.meta.url), 'utf8')); }
  catch { return null; }
};
const club = await load('lishogi-club');
if (!club) { console.log('public/data/lishogi-club.json is missing. Run scripts/import-lishogi.mjs first.'); process.exit(1); }
const strongDbs = (await Promise.all(['lishogi', 'pro', 'engine'].map(load))).filter(Boolean);

const BASE = { pawn: 'pawn', lance: 'lance', knight: 'knight', silver: 'silver', gold: 'gold', bishop: 'bishop', rook: 'rook', king: 'king',
  tokin: 'pawn', promotedlance: 'lance', promotedknight: 'knight', promotedsilver: 'silver', horse: 'bishop', dragon: 'rook' };
const VALUE = { pawn: 1, lance: 3, knight: 4, silver: 5, gold: 6, bishop: 8, rook: 10, king: 0 };

/** Counts each side's pieces, on the board and in hand, by unpromoted role. */
function material(pos) {
  const out = { sente: {}, gote: {} };
  for (const [, p] of pos.board) {
    const r = BASE[p.role];
    out[p.color][r] = (out[p.color][r] ?? 0) + 1;
  }
  for (const color of ['sente', 'gote']) {
    for (const [role, n] of pos.hands.color(color)) {
      if (n) out[color][BASE[role]] = (out[color][BASE[role]] ?? 0) + n;
    }
  }
  return out;
}

/** Pieces the mover lost and gained over the punishing line. */
function materialChange(pos, pv, mover) {
  const before = material(pos)[mover];
  let p = pos;
  for (const usi of pv.slice(0, 8)) {
    const next = play(p, usi);
    if (!next) break;
    p = next;
  }
  const after = material(p)[mover];
  const lost = [], gained = [];
  for (const r of Object.keys(VALUE)) {
    const d = (after[r] ?? 0) - (before[r] ?? 0);
    for (let i = 0; i < -d; i++) lost.push(r);
    for (let i = 0; i < d; i++) gained.push(r);
  }
  const sum = l => l.reduce((t, r) => t + VALUE[r], 0);
  return sum(lost) > sum(gained) ? { lost, gained } : undefined;
}

/** The first opponent promotion of a major piece in the punishing line. */
function promotion(pos, pv) {
  let p = pos;
  for (let i = 0; i < Math.min(pv.length, 5); i++) {
    const usi = pv[i];
    if (i % 2 === 0 && usi.endsWith('+')) {
      const piece = p.board.pieceAt(parseSquareName(usi.slice(0, 2)));
      if (piece && (piece.role === 'bishop' || piece.role === 'rook')) return { ply: i, role: piece.role };
    }
    const next = play(p, usi);
    if (!next) break;
    p = next;
  }
  return undefined;
}

/** Most common move here among stronger players. */
function strongChoice(k) {
  const tally = new Map();
  for (const db of strongDbs) {
    const node = db.tree[k];
    if (!node) continue;
    const total = Object.values(node).reduce((t, s) => t + s[0], 0);
    for (const [usi, s] of Object.entries(node)) tally.set(usi, (tally.get(usi) ?? 0) + s[0] / total);
  }
  return [...tally].sort((a, b) => b[1] - a[1])[0]?.[0];
}

// Trap lines from the lishogi study, indexed by position and move.
const traps = new Map();
for (const t of TRAP_LINES) {
  let pos = startPos();
  for (const usi of t.moves.split(' ')) {
    const k = `${posKey(pos)} ${usi}`;
    if (!traps.has(k)) traps.set(k, { title: t.title, url: t.url });
    const next = play(pos, usi);
    if (!next) break;
    pos = next;
  }
}

// Walk the club tree from the start and collect candidate moves.
const candidates = [];
const visited = new Set();
const stack = [{ pos: startPos(), path: [] }];
while (stack.length) {
  const { pos, path } = stack.pop();
  const k = posKey(pos);
  if (visited.has(k) || path.length >= MAX_PLY) continue;
  visited.add(k);
  const node = club.tree[k];
  if (!node) continue;
  const total = Object.values(node).reduce((t, s) => t + s[0], 0);
  for (const [usi, s] of Object.entries(node)) {
    const next = play(pos, usi);
    if (!next) continue;
    if (total >= MIN_POS_GAMES && s[0] >= MIN_MOVE_GAMES && s[0] / total >= MIN_SHARE) {
      candidates.push({ pos, path, k, usi, n: s[0], share: s[0] / total, s });
    }
    stack.push({ pos: next, path: [...path, usi] });
  }
}
candidates.sort((a, b) => b.n - a.n);
const checks = candidates.slice(0, Number(maxChecks));
console.log(`${club.games} club games, ${candidates.length} common moves, checking ${checks.length} with the engine at ${movetime} ms.`);

const engine = await NodeEngine.start();
const evals = new Map();
async function evalAt(path) {
  const key = path.join(' ');
  if (!evals.has(key)) evals.set(key, await engine.analyse(path, Number(movetime)));
  return evals.get(key);
}

const clamp = v => Math.max(-3000, Math.min(3000, v));
const entries = {};
let found = 0;
for (let i = 0; i < checks.length; i++) {
  const c = checks[i];
  const before = await evalAt(c.path);
  if (before.best === c.usi) continue;
  const after = await evalAt([...c.path, c.usi]);
  const loss = clamp(before.score) + clamp(after.score);
  if (process.env.DEBUG) console.log(`    ${c.path.length} ${c.usi} n=${c.n} loss=${Math.round(loss)} best=${before.best}`);
  if (loss < MISTAKE) continue;
  const mover = c.pos.turn;
  const won = c.s[mover === 'sente' ? 1 : 2];
  const decided = c.s[1] + c.s[2];
  const next = play(c.pos, c.usi);
  const e = {
    n: c.n,
    share: Math.round(c.share * 100) / 100,
    score: decided ? Math.round((won / decided) * 100) : undefined,
    loss: Math.round(loss),
    best: before.best,
    refute: after.pv.slice(0, 6),
  };
  if (after.score > 90000) e.mate = 100000 - after.score;
  else {
    const m = materialChange(next, after.pv, mover);
    if (m) e.material = m;
    else {
      const pr = promotion(next, after.pv);
      if (pr) e.promotes = pr.role;
    }
  }
  const strong = strongChoice(c.k);
  if (strong && strong !== c.usi) e.strong = strong;
  const trap = traps.get(`${c.k} ${c.usi}`);
  if (trap) e.trap = trap;
  (entries[c.k] ??= {})[c.usi] = e;
  found++;
  if (found % 10 === 0 || i === checks.length - 1) console.log(`  ${i + 1}/${checks.length} checked, ${found} mistakes`);
}
engine.quit();

const out = new URL('../public/data/mistakes.json', import.meta.url);
const json = JSON.stringify({ built: new Date().toISOString().slice(0, 10), games: club.games, positions: entries });
await writeFile(out, json);
console.log(`Found ${found} common mistakes. Wrote ${(json.length / 1024).toFixed(0)} KB to public/data/mistakes.json.`);
process.exit(0);
