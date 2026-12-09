// Castle matchup statistics from professional games (public/data/castles.json,
// built by scripts/build-castle-stats.mjs): which castles meet which, how they
// score, and real build orders so the trainer's opponent can build a castle too.
import { parseSquareName } from 'shogiops/util';
import type { Square } from 'shogiops/types';
import type { Side } from './board';
import { castleById, playOwn, startFor } from './castles';
import type { Pos } from './shogi';

export type Strategy = 'static' | 'central' | 'fourth' | 'third' | 'opposing';

export const STRATEGIES: { id: Strategy; name: string; desc: string }[] = [
  { id: 'static', name: 'Static rook', desc: 'The rook stays on its starting file and attacks on the right.' },
  { id: 'central', name: 'Central rook', desc: 'Ranging rook: the rook swings to the 5th file.' },
  { id: 'fourth', name: 'Fourth file rook', desc: 'Ranging rook: the rook swings to the 6th file (the 4th from its owner\'s left).' },
  { id: 'third', name: 'Third file rook', desc: 'Ranging rook: the rook swings to the 7th file.' },
  { id: 'opposing', name: 'Opposing rook', desc: 'Ranging rook: the rook swings to face the opponent\'s rook on the 8th file.' },
];

export const strategyName = (s: Strategy) => STRATEGIES.find(x => x.id === s)!.name;

/** [games, wins, draws] for the first castle (or strategy) named in the key. */
type Record3 = [number, number, number];

export interface CastleStats {
  built: string;
  games: number;
  castles: Record<string, { n: number; sente: number; gote: number }>;
  matchups: Record<string, Record3>;
  versus: Record<string, Record3>;
  builds: Record<string, string[]>;
}

let stats: CastleStats | null = null;
let loading: Promise<CastleStats | null> | null = null;

export function loadCastleStats(): Promise<CastleStats | null> {
  loading ??= fetch(`${import.meta.env.BASE_URL}data/castles.json`)
    .then(r => (r.ok ? r.json() : null))
    .then(d => (stats = d))
    .catch(() => null);
  return loading;
}

export const castleStats = () => stats;

export interface Matchup {
  id: string;
  games: number;
  /** Score for the castle being asked about, 0 to 1. */
  score: number;
}

const toMatchup = (id: string, r: Record3): Matchup => ({ id, games: r[0], score: (r[1] + r[2] / 2) / r[0] });

/** Castles that `mine` met in pro games, most common first. */
export function opponentsOf(mine: string): Matchup[] {
  if (!stats) return [];
  return Object.entries(stats.matchups)
    .filter(([k]) => k.startsWith(`${mine}|`))
    .map(([k, r]) => toMatchup(k.split('|')[1], r))
    .sort((a, b) => b.games - a.games);
}

/** Your castles against an opponent's castle, most played first. */
export function answersToCastle(theirs: string): Matchup[] {
  if (!stats) return [];
  return Object.entries(stats.matchups)
    .filter(([k]) => k.endsWith(`|${theirs}`))
    .map(([k, r]) => toMatchup(k.split('|')[0], r))
    .sort((a, b) => b.games - a.games);
}

/** Your castles against an opponent's strategy, most played first. */
export function answersToStrategy(s: Strategy): Matchup[] {
  if (!stats) return [];
  return Object.entries(stats.versus)
    .filter(([k]) => k.endsWith(`|${s}`))
    .map(([k, r]) => toMatchup(k.split('|')[0], r))
    .sort((a, b) => b.games - a.games);
}

/** How a castle does against each strategy. */
export function strategiesFor(mine: string): { s: Strategy; m: Matchup }[] {
  if (!stats) return [];
  return STRATEGIES.map(x => ({ s: x.id, r: stats!.versus[`${mine}|${x.id}`] }))
    .filter(x => x.r)
    .map(x => ({ s: x.s, m: toMatchup(mine, x.r!) }))
    .sort((a, b) => b.m.games - a.m.games);
}

/** Build orders (USI moves) for a castle played by `side`. */
export function buildsFor(id: string, side: Side): string[][] {
  return (stats?.builds[`${id}:${side}`] ?? []).map(s => s.split(' '));
}

/** The rook's strategy for a side in a position. */
export function rookStrategy(pos: Pos, side: Side): Strategy | undefined {
  for (let f = 1; f <= 9; f++) {
    for (const r of 'abcdefghi') {
      const p = pos.board.pieceAt(parseSquareName(`${f}${r}`) as Square);
      if (!p || p.color !== side || p.role !== 'rook') continue;
      const file = side === 'gote' ? 10 - f : f;
      if (file <= 4) return 'static';
      return file === 5 ? 'central' : file === 6 ? 'fourth' : file === 7 ? 'third' : 'opposing';
    }
  }
  return undefined;
}

/** The strategy a build order ends in, playing it with the other side standing still. */
export function buildStrategy(moves: string[], side: Side): Strategy | undefined {
  let pos = startFor(side);
  for (const u of moves) pos = playOwn(pos, u, side) ?? pos;
  return rookStrategy(pos, side);
}

export interface OpponentPlan {
  castle: string;
  moves: string[];
}

function pickWeighted<T>(items: { item: T; w: number }[]): T | undefined {
  const total = items.reduce((n, x) => n + x.w, 0);
  let r = Math.random() * total;
  for (const x of items) { r -= x.w; if (r <= 0) return x.item; }
  return items.at(-1)?.item;
}

/**
 * Chooses what the opponent builds against `mine`: a castle pros met it with,
 * weighted by how often, or one that fits the given strategy or castle.
 */
export function planOpponent(mine: string, oppSide: Side, want?: { castle?: string; strategy?: Strategy }): OpponentPlan | undefined {
  if (!stats) return undefined;
  const plan = (castle: string): OpponentPlan | undefined => {
    const b = buildsFor(castle, oppSide);
    const fits = want?.strategy ? b.filter(m => buildStrategy(m, oppSide) === want.strategy) : b;
    const moves = fits[Math.floor(Math.random() * fits.length)];
    return moves && castleById(castle) ? { castle, moves } : undefined;
  };
  if (want?.castle) return plan(want.castle);
  const everyCastle = () => Object.keys(stats!.castles).map(id => ({ item: id, w: stats!.castles[id].n }));
  // With a strategy wanted, any castle whose build order ends in it; otherwise the castles pros met this one with.
  let usable = (want?.strategy ? everyCastle() : opponentsOf(mine).map(m => ({ item: m.id, w: m.games }))).filter(c => plan(c.item));
  if (!usable.length) usable = everyCastle().filter(c => plan(c.item));
  const castle = pickWeighted(usable);
  return castle ? plan(castle) : undefined;
}

export const pct = (x: number) => `${Math.round(x * 100)}%`;
