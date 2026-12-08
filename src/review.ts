// Engine checks: how much a move loses compared with the engine's choice.
import type { Side } from './board';
import { engine, scoreValue } from './engine';
import { edgesAt, isMine, walk, type EngineCheck, type Repertoire } from './repertoire';
import type { Pos } from './shogi';

export interface MoveToCheck {
  pos: Pos;
  path: string[];
  usi: string;
}

/** Evaluates one move played after `path`. */
export async function checkMove(path: string[], usi: string, movetime: number): Promise<EngineCheck | undefined> {
  const before = await engine.analyze(path, { movetime });
  const best = before.lines[0];
  if (!best?.pv[0]) return undefined;
  if (best.pv[0] === usi) return { loss: 0, best: usi, depth: before.depth, at: Date.now() };
  const after = await engine.analyze([...path, usi], { movetime });
  const reply = after.lines[0];
  if (!reply) return undefined;
  const moveScore = -scoreValue(reply);
  const loss = Math.max(0, scoreValue(best) - moveScore);
  return { loss: Math.min(loss, 99999), best: best.pv[0], depth: Math.min(before.depth, after.depth), at: Date.now() };
}

/** Every one of your moves in a repertoire, shortest lines first. */
export function myMoves(rep: Repertoire, side: Side): MoveToCheck[] {
  const out: MoveToCheck[] = [];
  for (const node of walk(rep).values()) {
    if (!isMine(side, node.pos)) continue;
    for (const e of edgesAt(rep, node.pos)) out.push({ pos: node.pos, path: node.path, usi: e.usi });
  }
  return out.sort((a, b) => a.path.length - b.path.length);
}
