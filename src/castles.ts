// Castle trainer logic. The user builds a castle from the starting position
// while the opponent stands still, for Sente or (mirrored) for Gote.
import { makeSfen, parseSfen } from 'shogiops/sfen';
import { parseSquareName } from 'shogiops/util';
import type { Role, Square } from 'shogiops/types';
import type { Side } from './board';
import { CASTLES, type Castle } from './studies-data';
import { play, START_SFEN, type Pos } from './shogi';
import { isDue, isNew, newSrs, type Srs } from './srs';

export { CASTLES, type Castle };

const ROLES: Record<string, Role> = { K: 'king', G: 'gold', S: 'silver', N: 'knight', L: 'lance', P: 'pawn', B: 'bishop', R: 'rook' };
const RANKS = 'abcdefghi';

export interface Target {
  /** Square name such as "8h". */
  key: string;
  role: Role;
  color: Side;
}

/** The castle's pieces for one side. Gote's castle is Sente's turned around. */
export function targets(c: Castle, side: Side): Target[] {
  return c.pieces.split(' ').map(p => {
    const role = ROLES[p[0]];
    let file = Number(p[1]);
    let rank = RANKS.indexOf(p[2]);
    if (side === 'gote') { file = 10 - file; rank = 8 - rank; }
    return { key: `${file}${RANKS[rank]}`, role, color: side };
  });
}

/** Targets not yet in place. */
export function missing(pos: Pos, ts: Target[]): Target[] {
  return ts.filter(t => {
    const p = pos.board.pieceAt(parseSquareName(t.key) as Square);
    return !p || p.role !== t.role || p.color !== t.color;
  });
}

/** Returns the position with `side` to move, so only one side ever moves. */
export function withTurn(pos: Pos, side: Side): Pos {
  const parts = makeSfen(pos).split(' ');
  parts[1] = side === 'sente' ? 'b' : 'w';
  return parseSfen('standard', parts.join(' ')).unwrap() as Pos;
}

export function startFor(side: Side): Pos {
  return withTurn(parseSfen('standard', START_SFEN).unwrap() as Pos, side);
}

/** Plays the user's move and hands the turn straight back to them. */
export function playOwn(pos: Pos, usi: string, side: Side): Pos | undefined {
  const next = play(pos, usi);
  return next ? withTurn(next, side) : undefined;
}

export const cardKey = (c: Castle, side: Side) => `${c.id}:${side}`;

export function castleById(id: string): Castle | undefined {
  return CASTLES.find(c => c.id === id);
}

/** Castles to learn in order: easier (fewer moves) first, unknown length last. */
export function learningOrder(): Castle[] {
  return [...CASTLES].sort((a, b) => (a.par ?? 99) - (b.par ?? 99));
}

/** The next castle to train for a side: due ones first, then new ones. */
export function nextCastle(cards: Record<string, Srs>, side: Side, now = Date.now()): Castle | undefined {
  const order = learningOrder();
  const due = order.filter(c => cards[cardKey(c, side)] && !isNew(cards[cardKey(c, side)]) && isDue(cards[cardKey(c, side)], now))
    .sort((a, b) => cards[cardKey(a, side)].due - cards[cardKey(b, side)].due);
  if (due.length) return due[0];
  return order.find(c => !cards[cardKey(c, side)] || isNew(cards[cardKey(c, side)]));
}

export function cardFor(cards: Record<string, Srs>, c: Castle, side: Side): Srs {
  return cards[cardKey(c, side)] ?? newSrs();
}
