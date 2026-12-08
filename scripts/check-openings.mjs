// Verifies every opening line in src/openings-data.ts is legal shogi.
// Run with: node scripts/check-openings.mjs
import { initialSfen, parseSfen } from 'shogiops/sfen';
import { parseUsi } from 'shogiops/util';
import { OPENINGS } from '../src/openings-data.ts';
import { SENPOU_LINES } from '../src/senpouzukan-data.ts';

import { TRAP_LINES } from '../src/studies-data.ts';

const ALL = [...OPENINGS, ...TRAP_LINES, ...SENPOU_LINES.map(l => ({ id: `sz-${l.ch}-${l.fig}`, moves: l.moves }))];
let failed = 0;
const ids = new Set();
for (const o of ALL) {
  if (ids.has(o.id)) { console.log(`DUPLICATE id ${o.id}`); failed++; }
  ids.add(o.id);
  let pos = parseSfen('standard', initialSfen('standard')).unwrap();
  const moves = o.moves.split(/\s+/);
  for (let i = 0; i < moves.length; i++) {
    const md = parseUsi(moves[i]);
    if (!md || !pos.isLegal(md)) {
      console.log(`ILLEGAL ${o.id}: move ${i + 1} ${moves[i]}`);
      failed++;
      break;
    }
    pos = pos.play(md);
  }
}
console.log(failed ? `${failed} problem(s) found.` : `All ${OPENINGS.length} openings, ${TRAP_LINES.length} trap lines and ${SENPOU_LINES.length} Senpouzukan lines are legal.`);
process.exit(failed ? 1 : 0);
