// Thin helpers over shogiops (GPL-3.0-or-later) for standard shogi.
import { initialSfen, makeSfen, parseSfen } from 'shogiops/sfen';
import { makeUsi, parseSquareName, parseUsi } from 'shogiops/util';
import { makeWesternMoveOrDrop } from 'shogiops/notation/move/western';
import { makeJapaneseMoveOrDrop } from 'shogiops/notation/move/japanese';
import { normalizedKifLines, parseKifMoveOrDrop } from 'shogiops/notation/game/kif';
import type { Shogi } from 'shogiops/position/rules/shogi';
import type { MoveOrDrop, Role, Square } from 'shogiops/types';

export type Pos = Shogi;
export type Notation = 'western' | 'japanese';

export const START_SFEN = initialSfen('standard');

export function startPos(): Pos {
  return parseSfen('standard', START_SFEN).unwrap();
}

/** Position identity used as a repertoire key: board, side to move and hands. */
export function posKey(pos: Pos): string {
  return makeSfen(pos).split(' ').slice(0, 3).join(' ');
}

export function legalMove(pos: Pos, usi: string): MoveOrDrop | undefined {
  const md = parseUsi(usi);
  return md && pos.isLegal(md) ? md : undefined;
}

/** Plays a USI move, returning the new position, or undefined if illegal. */
export function play(pos: Pos, usi: string): Pos | undefined {
  const md = legalMove(pos, usi);
  return md ? (pos.play(md) as Pos) : undefined;
}

/** Positions along a line: result[0] is the start, result[i] is after i moves. Stops at the first illegal move. */
export function replay(usis: string[], from: Pos = startPos()): Pos[] {
  const out = [from];
  let pos = from;
  for (const usi of usis) {
    const next = play(pos, usi);
    if (!next) break;
    out.push(next);
    pos = next;
  }
  return out;
}

function lastDestOf(pos: Pos): Square | undefined {
  return pos.lastMoveOrDrop?.to;
}

export function moveLabel(pos: Pos, usi: string, notation: Notation): string {
  const md = parseUsi(usi);
  if (!md) return usi;
  const label = notation === 'japanese'
    ? makeJapaneseMoveOrDrop(pos, md, lastDestOf(pos))
    : makeWesternMoveOrDrop(pos, md);
  return label ?? usi;
}

const USI_TOKEN = /^(?:[1-9][a-i][1-9][a-i]\+?|[PLNSGBR]\*[1-9][a-i])$/;

export interface ImportResult {
  moves: string[];
  error?: string;
}

/**
 * Reads a move list from pasted text. Accepts KIF (Japanese game records),
 * a list of USI moves, or a USI "position startpos moves ..." command.
 * Lines must start from the normal starting position.
 */
export function parseMoveText(text: string): ImportResult {
  const trimmed = text.trim();
  if (!trimmed) return { moves: [], error: 'Paste a KIF record or a list of USI moves.' };

  const tokens = trimmed.replace(/^position\s+startpos\s+moves\s+/i, '').split(/\s+/);
  if (tokens.every(t => USI_TOKEN.test(t))) return validate(tokens);
  if (/^position\s+sfen/i.test(trimmed) || /^sfen\s/i.test(trimmed)) {
    return { moves: [], error: 'Only lines from the normal starting position can be imported.' };
  }

  // KIF: lines that start with a move number.
  const moves: string[] = [];
  let pos = startPos();
  for (const line of normalizedKifLines(trimmed)) {
    const m = line.match(/^\s*\d+\s+(\S+)/);
    if (!m) continue;
    const text = m[1];
    if (/投了|中断|千日手|詰み|持将棋|反則|切れ/.test(text)) break;
    const md = parseKifMoveOrDrop(text, lastDestOf(pos));
    if (!md || !pos.isLegal(md)) {
      return { moves, error: `Could not read move ${moves.length + 1} ("${text}").` };
    }
    moves.push(makeUsi(md));
    pos = pos.play(md) as Pos;
  }
  if (!moves.length) return { moves, error: 'No moves found. Paste a KIF record or USI moves like 7g7f 3c3d.' };
  return { moves };
}

function validate(usis: string[]): ImportResult {
  let pos = startPos();
  for (let i = 0; i < usis.length; i++) {
    const next = play(pos, usis[i]);
    if (!next) return { moves: usis.slice(0, i), error: `Move ${i + 1} (${usis[i]}) is not legal here.` };
    pos = next;
  }
  return { moves: usis };
}

export function dropUsi(role: string, key: string): string {
  return makeUsi({ role: role as Role, to: parseSquareName(key) as Square });
}
