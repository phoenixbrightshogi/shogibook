// Compares imported games with the user's repertoire, like Chessbook's game
// review: where you left your preparation, where the opponent did, and
// (with the engine) which of your opening moves were mistakes.
import type { Side } from './board';
import type { StoredGame } from './explorer';
import { edgesAt, type Repertoire } from './repertoire';
import { replay, type Pos } from './shogi';
import type { Store } from './storage';

export type ReviewKind =
  /** You played a different move from the one in your repertoire. */
  | 'deviated'
  /** The opponent played a move your repertoire does not cover. */
  | 'new-reply'
  /** Your repertoire has no move for you here. */
  | 'end-of-prep'
  /** You followed your repertoire through every counted move. */
  | 'followed'
  /** Your repertoire for this side is empty. */
  | 'no-rep';

export interface GameReview {
  side: Side;
  kind: ReviewKind;
  /** Index of the move where it happened (0 = first move of the game). */
  ply: number;
  /** Moves before that point. */
  path: string[];
  /** Position before that move. */
  pos: Pos;
  /** The move played in the game at that point. */
  played?: string;
  /** Your repertoire's move at that point, for deviations. */
  expected?: string;
  /** Moves of the game that matched your repertoire. */
  inBook: number;
}

const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, '');

/** Which side the user played: set by hand, or matched against their names. */
export function mySide(g: StoredGame, playerNames: string): Side | undefined {
  if (g.me) return g.me;
  const names = playerNames.split(',').map(norm).filter(Boolean);
  if (!names.length) return undefined;
  const hit = (n?: string) => !!n && names.some(x => norm(n).includes(x));
  const s = hit(g.sente);
  const o = hit(g.gote);
  return s && !o ? 'sente' : o && !s ? 'gote' : undefined;
}

export function reviewGame(store: Store, g: StoredGame, side: Side): GameReview {
  const rep: Repertoire = store[side];
  const positions = replay(g.moves);
  const at = (i: number, kind: ReviewKind, extra: Partial<GameReview> = {}): GameReview =>
    ({ side, kind, ply: i, path: g.moves.slice(0, i), pos: positions[i], played: g.moves[i], inBook: i, ...extra });
  if (!Object.keys(rep.positions).length) return at(0, 'no-rep', { inBook: 0 });
  for (let i = 0; i < positions.length - 1; i++) {
    const pos = positions[i];
    const usi = g.moves[i];
    const edges = edgesAt(rep, pos);
    if (edges.some(e => e.usi === usi)) continue;
    if (pos.turn === side) {
      return edges.length ? at(i, 'deviated', { expected: edges[0].usi }) : at(i, 'end-of-prep');
    }
    return at(i, 'new-reply');
  }
  return at(positions.length - 1, 'followed', { played: undefined });
}

/** Result of the game for the user. */
export function outcome(g: StoredGame, side: Side): 'win' | 'loss' | 'draw' | undefined {
  if (!g.winner) return undefined;
  if (g.winner === 'draw') return 'draw';
  return g.winner === side ? 'win' : 'loss';
}
