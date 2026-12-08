// Checks the KIF and CSA game readers in src/games.ts against small samples.
// Run with: node scripts/check-games.mjs
import { parseGameText } from '../src/games.ts';

const cases = [
  {
    name: 'KIF with resignation (Gote resigns at move 6, Sente wins)',
    file: 'a.kif',
    text: `開始日時：2024/01/01 10:00:00
手合割：平手
先手：A
後手：B
手数----指手---------消費時間--
   1 ７六歩(77)   ( 0:01/00:00:01)
   2 ３四歩(33)   ( 0:01/00:00:01)
   3 ２六歩(27)   ( 0:01/00:00:02)
   4 ４四歩(43)   ( 0:01/00:00:02)
   5 ４八銀(39)   ( 0:01/00:00:03)
   6 投了
まで5手で先手の勝ち
`,
    expect: { games: 1, moves: ['7g7f', '3c3d', '2g2f', '4c4d', '3i4h'], winner: 'sente' },
  },
  {
    name: 'KIF with 同 and variation section',
    file: 'b.kif',
    text: `手合割：平手
手数----指手---------消費時間--
   1 ７六歩(77)
   2 ３四歩(33)
   3 ２二角成(88)
   4 同　銀(31)
   5 投了

変化：3手
   3 ２六歩(27)
`,
    expect: { games: 1, moves: ['7g7f', '3c3d', '8h2b+', '3a2b'], winner: 'gote' },
  },
  {
    name: 'Handicap KIF is skipped',
    file: 'c.kif',
    text: `手合割：香落ち
手数----指手---------消費時間--
   1 ３四歩(33)
`,
    expect: { games: 0, skipped: 1 },
  },
  {
    name: 'CSA with two games',
    file: 'd.csa',
    text: `V2.2
PI
+
+7776FU
T1
-3334FU
T1
%TORYO
/
V2.2
PI
+
+2726FU
-8384FU
+2625FU
%SENNICHITE
`,
    // After two moves it is Sente's turn, so %TORYO means Sente resigned.
    expect: { games: 2, moves: ['7g7f', '3c3d'], winner: 'gote' },
  },
  {
    name: 'CSA moves written without + or -',
    file: 'e.csa',
    text: `V2.2
PI
+
7776FU
3334FU
2726FU
%TORYO
`,
    expect: { games: 1, moves: ['7g7f', '3c3d', '2g2f'], winner: 'sente' },
  },
  {
    name: 'Unreadable file counts as failed',
    file: 'f.kif',
    text: 'hello world',
    expect: { games: 0, failed: 1 },
  },
];

let failed = 0;
for (const c of cases) {
  const r = parseGameText(c.text, c.file);
  const g = r.games[0];
  const problems = [];
  if (r.games.length !== c.expect.games) problems.push(`games ${r.games.length} != ${c.expect.games}`);
  if (c.expect.skipped !== undefined && r.skipped !== c.expect.skipped) problems.push(`skipped ${r.skipped}`);
  if (c.expect.failed !== undefined && r.failed !== c.expect.failed) problems.push(`failed ${r.failed}`);
  if (c.expect.moves && g?.moves.join(' ') !== c.expect.moves.join(' ')) problems.push(`moves ${g?.moves.join(' ')}`);
  if (c.expect.winner && g?.winner !== c.expect.winner) problems.push(`winner ${g?.winner}`);
  console.log(`${problems.length ? 'FAIL' : 'ok  '} ${c.name}${problems.length ? `: ${problems.join('; ')}` : ''}`);
  if (problems.length) failed++;
}
const second = parseGameText(cases[3].text, 'd.csa').games[1];
if (second?.winner !== 'draw') { console.log(`FAIL CSA second game winner ${second?.winner}`); failed++; }
process.exit(failed ? 1 : 0);
