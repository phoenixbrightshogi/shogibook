// Reads game records (KIF and CSA) into USI move lists with a result.
// Only imports shogiops so scripts/check-games.mjs can load it in Node.
import { initialSfen, makeSfen, parseSfen } from 'shogiops/sfen';
import { makeUsi } from 'shogiops/util';
import { normalizedKifLines, parseKifMoveOrDrop } from 'shogiops/notation/game/kif';
import { normalizedCsaLines, parseCsaHeader, parseCsaMoveOrDrop } from 'shogiops/notation/game/csa';
import type { Shogi } from 'shogiops/position/rules/shogi';

export type Winner = 'sente' | 'gote' | 'draw' | undefined;

export interface ParsedGame {
  moves: string[];
  winner: Winner;
  /** Player names and start date from the header, when present. */
  sente?: string;
  gote?: string;
  date?: string;
}

function kifHeader(text: string, key: string): string | undefined {
  const v = text.match(new RegExp(`^${key}[：:]\\s*(.*)$`, 'm'))?.[1]?.trim();
  return v || undefined;
}

export interface ParseOutcome {
  games: ParsedGame[];
  /** Games skipped because they are handicap games or start from a custom position. */
  skipped: number;
  /** Games that could not be read at all. */
  failed: number;
}

const START = initialSfen('standard');

function start(): Shogi {
  return parseSfen('standard', START).unwrap();
}

/** Decodes file bytes as UTF-8, falling back to Shift_JIS (common for .kif files). */
export function decodeGameFile(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^﻿/, '');
  } catch {
    return new TextDecoder('shift_jis').decode(bytes);
  }
}

export function parseGameText(text: string, fileName = ''): ParseOutcome {
  const isCsa = /\.csa$/i.test(fileName) || (/^\s*(V2|PI|P1|[+-]\d{4}[A-Z]{2})/m.test(text) && !/手合割|指手|^\s*1\s/m.test(text));
  return isCsa ? parseCsaText(text) : parseKifText(text);
}

// ---------- KIF ----------

function sideToMoveAtPly(ply: number): 'sente' | 'gote' {
  // Move 1 is Sente's, move 2 is Gote's, and so on.
  return ply % 2 === 1 ? 'sente' : 'gote';
}

function other(side: 'sente' | 'gote'): 'sente' | 'gote' {
  return side === 'sente' ? 'gote' : 'sente';
}

function parseKifText(text: string): ParseOutcome {
  // Some files hold several games, each starting with a "開始日時" header line.
  const chunks = (text.match(/^開始日時/gm)?.length ?? 0) > 1 ? text.split(/^(?=開始日時)/m) : [text];
  const out: ParseOutcome = { games: [], skipped: 0, failed: 0 };
  for (const chunk of chunks) {
    if (!/^\s*1\s+\S/m.test(chunk)) continue;
    const handicap = chunk.match(/手合割[：:]\s*(\S+)/)?.[1];
    if ((handicap && handicap !== '平手') || /後手の持駒|先手の持駒|上手の持駒/.test(chunk)) {
      out.skipped++;
      continue;
    }
    const game = parseKifGame(chunk);
    if (game) out.games.push(game);
    else out.failed++;
  }
  if (!out.games.length && !out.skipped && !out.failed) out.failed = 1;
  return out;
}

function parseKifGame(text: string): ParsedGame | undefined {
  let pos = start();
  const moves: string[] = [];
  let winner: Winner;
  for (const line of normalizedKifLines(text)) {
    if (/^変化/.test(line)) break; // variations follow the main line
    const m = line.match(/^\s*(\d+)\s+(同\s*\S+|\S+)/);
    if (!m) continue;
    const ply = Number(m[1]);
    const token = m[2].replace(/\s+/g, '');
    if (/投了|詰み|切れ/.test(token)) { winner = other(sideToMoveAtPly(ply)); break; }
    if (/千日手|持将棋/.test(token)) { winner = 'draw'; break; }
    if (/中断|反則|入玉|不戦/.test(token)) break;
    const md = parseKifMoveOrDrop(token, pos.lastMoveOrDrop?.to);
    if (!md || !pos.isLegal(md)) return moves.length >= 2 ? { moves, winner: undefined } : undefined;
    moves.push(makeUsi(md));
    pos = pos.play(md) as Shogi;
  }
  const summary = text.match(/まで\d+手で(先手|後手|下手|上手)の(勝ち|反則勝ち)/);
  if (summary) winner = summary[1] === '先手' || summary[1] === '下手' ? 'sente' : 'gote';
  if (!moves.length) return undefined;
  return {
    moves, winner,
    sente: kifHeader(text, '先手') ?? kifHeader(text, '下手'),
    gote: kifHeader(text, '後手') ?? kifHeader(text, '上手'),
    date: kifHeader(text, '開始日時')?.replace(/\//g, '-').slice(0, 10),
  };
}

// ---------- CSA ----------

function parseCsaText(text: string): ParseOutcome {
  const out: ParseOutcome = { games: [], skipped: 0, failed: 0 };
  for (const chunk of text.split(/^\/\s*$/m)) {
    if (!/^[+-]?\d{4}[A-Z]{2}/m.test(chunk)) continue;
    const header = parseCsaHeader(chunk);
    if (!header.isOk || makeSfen(header.value) !== START) {
      if (header.isOk) out.skipped++;
      else out.failed++;
      continue;
    }
    let pos = header.value;
    const moves: string[] = [];
    let winner: Winner;
    let broken = false;
    for (const line of normalizedCsaLines(chunk)) {
      if (/^[+-]?\d{4}[A-Z]{2}/.test(line)) {
        // Some tools write moves without the leading + or -; add it from the side to move.
        const csaMove = /^[+-]/.test(line) ? line.slice(0, 7) : `${pos.turn === 'sente' ? '+' : '-'}${line.slice(0, 6)}`;
        const md = parseCsaMoveOrDrop(pos, csaMove);
        if (!md || !pos.isLegal(md)) { broken = true; break; }
        moves.push(makeUsi(md));
        pos = pos.play(md) as Shogi;
      } else if (/^%(TORYO|TIME_UP|ILLEGAL_MOVE|TSUMI)/.test(line)) {
        // The side to move resigned, ran out of time or was mated.
        winner = pos.turn === 'sente' ? 'gote' : 'sente';
        break;
      } else if (/^%(SENNICHITE|JISHOGI|HIKIWAKE)/.test(line)) {
        winner = 'draw';
        break;
      } else if (/^%KACHI/.test(line)) {
        winner = pos.turn;
        break;
      }
    }
    const name = (sign: string) => chunk.match(new RegExp(`^N\\${sign}(.+)$`, 'm'))?.[1]?.trim() || undefined;
    const date = chunk.match(/^\$START_TIME:(\S+)/m)?.[1]?.replace(/\//g, '-').slice(0, 10);
    if (moves.length && !(broken && moves.length < 2)) out.games.push({ moves, winner: broken ? undefined : winner, sente: name('+'), gote: name('-'), date });
    else out.failed++;
  }
  if (!out.games.length && !out.skipped && !out.failed) out.failed = 1;
  return out;
}
