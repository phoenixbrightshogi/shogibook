// Repertoire model: a graph of positions (keyed by SFEN without move number)
// to the moves you have prepared. Transpositions merge automatically.
import type { Side } from './board';
import { play, posKey, startPos, type Pos } from './shogi';
import { grade, isDue, newSrs, type Srs } from './srs';

export interface EngineCheck {
  /** Centipawns this move loses compared with the engine's best move. */
  loss: number;
  /** The engine's preferred move in USI. */
  best: string;
  depth: number;
  /** When the check ran, epoch ms. */
  at: number;
}

export interface Edge {
  usi: string;
  note?: string;
  /** Only present on your own moves: these are the ones you are quizzed on. */
  srs?: Srs;
  /** Engine review result, only for your own moves. */
  check?: EngineCheck;
}

export interface Repertoire {
  positions: Record<string, Edge[]>;
}

export function emptyRepertoire(): Repertoire {
  return { positions: {} };
}

export function edgesAt(rep: Repertoire, pos: Pos): Edge[] {
  return rep.positions[posKey(pos)] ?? [];
}

export function isMine(side: Side, pos: Pos): boolean {
  return pos.turn === side;
}

/** Adds a move. Returns true if it was new. */
export function addMove(rep: Repertoire, side: Side, pos: Pos, usi: string): boolean {
  const key = posKey(pos);
  const list = rep.positions[key] ?? (rep.positions[key] = []);
  if (list.some(e => e.usi === usi)) return false;
  list.push(isMine(side, pos) ? { usi, srs: newSrs() } : { usi });
  return true;
}

/** Adds every move of a line from the start position. Returns how many were new. */
export function addLine(rep: Repertoire, side: Side, usis: string[]): number {
  let pos = startPos();
  let added = 0;
  for (const usi of usis) {
    const next = play(pos, usi);
    if (!next) break;
    if (addMove(rep, side, pos, usi)) added++;
    pos = next;
  }
  return added;
}

export function removeMove(rep: Repertoire, pos: Pos, usi: string): void {
  const key = posKey(pos);
  const list = rep.positions[key];
  if (!list) return;
  rep.positions[key] = list.filter(e => e.usi !== usi);
  if (!rep.positions[key].length) delete rep.positions[key];
  prune(rep);
}

export function setNote(rep: Repertoire, pos: Pos, usi: string, note: string): void {
  const edge = edgesAt(rep, pos).find(e => e.usi === usi);
  if (!edge) return;
  if (note.trim()) edge.note = note;
  else delete edge.note;
}

export function gradeMove(rep: Repertoire, pos: Pos, usi: string, correct: boolean): void {
  const edge = edgesAt(rep, pos).find(e => e.usi === usi);
  if (edge?.srs) edge.srs = grade(edge.srs, correct);
}

export interface Node {
  pos: Pos;
  /** Shortest line from the start position to this node. */
  path: string[];
}

/** Breadth-first walk over every position reachable from the start. */
export function walk(rep: Repertoire): Map<string, Node> {
  const start = startPos();
  const seen = new Map<string, Node>([[posKey(start), { pos: start, path: [] }]]);
  const queue: Node[] = [{ pos: start, path: [] }];
  while (queue.length) {
    const node = queue.shift()!;
    for (const e of edgesAt(rep, node.pos)) {
      const next = play(node.pos, e.usi);
      if (!next) continue;
      const k = posKey(next);
      if (seen.has(k)) continue;
      const child = { pos: next, path: [...node.path, e.usi] };
      seen.set(k, child);
      queue.push(child);
    }
  }
  return seen;
}

/** Removes positions that can no longer be reached from the start. */
export function prune(rep: Repertoire): void {
  const reachable = walk(rep);
  for (const key of Object.keys(rep.positions)) {
    if (!reachable.has(key)) delete rep.positions[key];
  }
}

/** Number of moves below a position (inclusive of its own edges), counting each position once. */
export function subtreeSize(rep: Repertoire, pos: Pos, limit = 5000): number {
  const seen = new Set<string>();
  const stack = [pos];
  let count = 0;
  while (stack.length && count < limit) {
    const p = stack.pop()!;
    const k = posKey(p);
    if (seen.has(k)) continue;
    seen.add(k);
    for (const e of edgesAt(rep, p)) {
      count++;
      const next = play(p, e.usi);
      if (next) stack.push(next);
    }
  }
  return count;
}

export interface RepStats {
  myMoves: number;
  theirMoves: number;
  due: number;
  fresh: number;
}

export function stats(rep: Repertoire, side: Side, now = Date.now()): RepStats {
  const s: RepStats = { myMoves: 0, theirMoves: 0, due: 0, fresh: 0 };
  for (const node of walk(rep).values()) {
    for (const e of edgesAt(rep, node.pos)) {
      if (isMine(side, node.pos)) {
        s.myMoves++;
        if (e.srs && isDue(e.srs, now)) {
          if (e.srs.reps === 0 && e.srs.lapses === 0 && e.srs.due === 0) s.fresh++;
          else s.due++;
        }
      } else {
        s.theirMoves++;
      }
    }
  }
  return s;
}
