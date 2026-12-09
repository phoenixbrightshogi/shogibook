// Finds which castle each side built in cached professional games and
// writes castle matchup statistics to public/data/castles.json:
//   - how often each castle is played and how it scores against each other castle
//   - how each castle scores against each opponent strategy (static or ranging rook)
//   - short build orders taken from real games, used by the castle trainer so the
//     opponent builds a castle of their own.
// Only aggregated counts and move orders are written; no names or whole games.
//
// Run after scripts/import-shogidb2.mjs has filled scripts/.cache/shogidb2:
//   node scripts/build-castle-stats.mjs
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { parseSfen } from 'shogiops/sfen';
import { makeSquareName, makeUsi, parseSquareName, parseUsi } from 'shogiops/util';
import { parseGameText } from '../src/games.ts';
import { CASTLES } from '../src/studies-data.ts';

const CACHE = new URL('./.cache/shogidb2/', import.meta.url);
const OUT = new URL('../public/data/castles.json', import.meta.url);
const START = 'lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1';
/** Castles are looked for in the first MAX_PLY plies, before the fighting breaks them up. */
const MAX_PLY = 70;
/** Strategy is read from the rook's file at this ply. */
const STRATEGY_PLY = 24;
const SEQS_PER_CASTLE = 4;

const ROLES = { K: 'king', G: 'gold', S: 'silver', N: 'knight', L: 'lance', P: 'pawn', B: 'bishop', R: 'rook' };
const RANKS = 'abcdefghi';

function targets(c, side) {
  return c.pieces.split(' ').map(p => {
    let file = Number(p[1]);
    let rank = RANKS.indexOf(p[2]);
    if (side === 'gote') { file = 10 - file; rank = 8 - rank; }
    return { sq: parseSquareName(`${file}${RANKS[rank]}`), role: ROLES[p[0]], pawn: p[0] === 'P' };
  });
}

const SHAPES = { sente: [], gote: [] };
for (const c of CASTLES) for (const side of ['sente', 'gote']) {
  const ts = targets(c, side);
  SHAPES[side].push({ id: c.id, pieces: ts.filter(t => !t.pawn), pawns: ts.filter(t => t.pawn) });
}

const has = (pos, side, t) => {
  const p = pos.board.pieceAt(t.sq);
  return p && p.role === t.role && p.color === side;
};

/** The most specific castle whose pieces (not counting pawns) are all in place. */
export function detect(pos, side) {
  let best, bestScore = -1;
  for (const s of SHAPES[side]) {
    if (!s.pieces.every(t => has(pos, side, t))) continue;
    const score = s.pieces.length * 10 + s.pawns.filter(t => has(pos, side, t)).length;
    if (score > bestScore) { best = s.id; bestScore = score; }
  }
  return best;
}

/** Static rook, or which ranging rook, from the rook's file. */
function strategy(pos, side) {
  for (let sq = 0; sq < 144; sq++) {
    const p = pos.board.pieceAt(sq);
    if (!p || p.color !== side || p.role !== 'rook') continue;
    let file = Number(makeSquareName(sq)[0]);
    if (side === 'gote') file = 10 - file;
    if (file <= 4) return 'static';
    return { 5: 'central', 6: 'fourth', 7: 'third', 8: 'opposing', 9: 'opposing' }[file];
  }
  return undefined;
}

const startPos = () => parseSfen('standard', START).unwrap();

/** Plays one side's moves alone; returns the castle built, or nothing if a move fails or captures. */
function standalone(moves, side) {
  const sfen = START.replace(' b ', side === 'sente' ? ' b ' : ' w ');
  let pos = parseSfen('standard', sfen).unwrap();
  for (const u of moves) {
    const md = parseUsi(u);
    if (!md || !pos.isLegal(md)) return undefined;
    if ('from' in md && pos.board.pieceAt(md.to)) return undefined;
    pos = pos.play(md);
    pos.turn = side;
  }
  return detect(pos, side);
}

async function main() {
  const files = (await readdir(CACHE)).filter(f => f.startsWith('game-'));
  const castles = {};
  const matchups = {};
  const versus = {};
  const seqs = {};
  let games = 0;
  const bump = (obj, key, win, draw) => {
    const r = (obj[key] ??= [0, 0, 0]);
    r[0]++; if (win) r[1]++; if (draw) r[2]++;
  };

  for (const f of files) {
    const g = JSON.parse(await readFile(new URL(f, CACHE), 'utf8'));
    const parsed = parseGameText(`V2.2\nPI\n+\n${g.moves.join('\n')}\n`, 'g.csa').games[0];
    if (!parsed || parsed.moves.length < 30) continue;
    const winner = g.result === 'sente_win' ? 'sente' : g.result === 'gote_win' ? 'gote' : g.result === 'draw' ? 'draw' : undefined;
    if (!winner) continue;
    let pos = startPos();
    const found = { sente: undefined, gote: undefined };
    const firstPly = { sente: {}, gote: {} };
    const strat = {};
    const own = { sente: [], gote: [] };
    for (let ply = 0; ply < Math.min(MAX_PLY, parsed.moves.length); ply++) {
      const side = pos.turn;
      const md = parseUsi(parsed.moves[ply]);
      if (!md || !pos.isLegal(md)) break;
      own[side].push(makeUsi(md));
      pos = pos.play(md);
      const c = detect(pos, side);
      if (c) {
        found[side] = c;
        firstPly[side][c] ??= own[side].length;
      }
      if (ply + 1 === STRATEGY_PLY) for (const s of ['sente', 'gote']) strat[s] = strategy(pos, s);
    }
    games++;
    for (const side of ['sente', 'gote']) {
      const opp = side === 'sente' ? 'gote' : 'sente';
      const mine = found[side];
      if (!mine) continue;
      const win = winner === side, draw = winner === 'draw';
      castles[mine] ??= { n: 0, sente: 0, gote: 0 };
      castles[mine].n++; castles[mine][side]++;
      if (found[opp]) bump(matchups, `${mine}|${found[opp]}`, win, draw);
      if (strat[opp]) bump(versus, `${mine}|${strat[opp]}`, win, draw);
      // Build order: this side's moves up to the castle, if they also work with the opponent standing still.
      const moves = own[side].slice(0, firstPly[side][mine]);
      const key = `${mine}:${side}`;
      const list = (seqs[key] ??= []);
      if (moves.length <= 24 && !list.some(m => m.join() === moves.join()) && standalone(moves, side) === mine) list.push(moves);
    }
  }

  for (const key of Object.keys(seqs)) {
    seqs[key].sort((a, b) => a.length - b.length);
    seqs[key] = seqs[key].slice(0, SEQS_PER_CASTLE).map(m => m.join(' '));
    if (!seqs[key].length) delete seqs[key];
  }
  const out = { source: 'shogidb2.com professional games', built: new Date().toISOString().slice(0, 10), games, castles, matchups, versus, builds: seqs };
  const text = JSON.stringify(out);
  await writeFile(OUT, text);
  console.log(`${games} games, ${Object.keys(castles).length} castles seen, ${Object.keys(matchups).length} matchups, ${Object.keys(seqs).length} build orders, ${(text.length / 1024).toFixed(0)} KB`);
  for (const [id, c] of Object.entries(castles).sort((a, b) => b[1].n - a[1].n)) console.log(`  ${id.padEnd(26)} ${c.n}`);
}

main().catch(e => { console.error(e); process.exit(1); });
