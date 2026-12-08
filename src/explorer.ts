// Opening statistics built from the user's own game files. Everything stays
// on this device in IndexedDB; nothing is uploaded or published.
import type { ParsedGame } from './games';
import { play, posKey, startPos, type Pos } from './shogi';

export interface MoveStat {
  /** Games where this move was played. */
  n: number;
  /** Of those, games Sente won and games Gote won. */
  s: number;
  g: number;
}

export interface ExplorerData {
  version: 1;
  games: number;
  /** Number of moves from each game that were counted. */
  depth: number;
  /** Simple hashes of imported games, used to skip duplicates. */
  hashes: number[];
  tree: Record<string, Record<string, MoveStat>>;
  /** The imported games themselves (opening moves only), for game review. */
  list?: StoredGame[];
}

export interface StoredGame {
  /** Hash of the full move list, also used as an id. */
  h: number;
  /** The first `depth` moves, in USI. */
  moves: string[];
  /** Total number of moves in the game. */
  length: number;
  winner: ParsedGame['winner'];
  sente?: string;
  gote?: string;
  date?: string;
  /** Imported at, in milliseconds. */
  at: number;
  /** Which side the user played, when they set it by hand. */
  me?: 'sente' | 'gote';
}

export interface ExplorerMove extends MoveStat {
  usi: string;
  /** Share of games in this position that continued with this move, 0 to 1. */
  share: number;
}

export const DEFAULT_DEPTH = 40;
const DB_NAME = 'shogibook';
const STORE = 'kv';
const KEY = 'explorer';

let data: ExplorerData = empty();
let hashSet = new Set<number>();

function empty(depth = DEFAULT_DEPTH): ExplorerData {
  return { version: 1, games: 0, depth, hashes: [], tree: {} };
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idb<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => { db.close(); resolve(req.result); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

export async function loadExplorer(): Promise<void> {
  try {
    const stored = await idb<ExplorerData | undefined>('readonly', s => s.get(KEY));
    if (stored?.version === 1) data = stored;
  } catch {
    // IndexedDB unavailable (private window, blocked storage): run with an empty explorer.
  }
  hashSet = new Set(data.hashes);
}

export async function saveExplorer(): Promise<boolean> {
  data.hashes = [...hashSet];
  try {
    await idb('readwrite', s => s.put(data, KEY));
    return true;
  } catch {
    return false;
  }
}

export async function clearExplorer(): Promise<void> {
  data = empty(data.depth);
  hashSet = new Set();
  await saveExplorer();
}

export function explorer(): ExplorerData {
  return data;
}

function hashMoves(moves: string[]): number {
  let h = 2166136261;
  const s = moves.join(' ');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Adds one game. Returns false if the same game was already imported. */
export function addGame(game: ParsedGame): boolean {
  const h = hashMoves(game.moves);
  if (hashSet.has(h)) return false;
  hashSet.add(h);
  data.games++;
  (data.list ??= []).push({
    h, moves: game.moves.slice(0, data.depth), length: game.moves.length, winner: game.winner,
    sente: game.sente, gote: game.gote, date: game.date, at: Date.now(),
  });
  let pos = startPos();
  for (const usi of game.moves.slice(0, data.depth)) {
    const key = posKey(pos);
    const node = data.tree[key] ?? (data.tree[key] = {});
    const stat = node[usi] ?? (node[usi] = { n: 0, s: 0, g: 0 });
    stat.n++;
    if (game.winner === 'sente') stat.s++;
    else if (game.winner === 'gote') stat.g++;
    const next = play(pos, usi);
    if (!next) break;
    pos = next;
  }
  return true;
}

export function movesAt(pos: Pos): ExplorerMove[] {
  const node = data.tree[posKey(pos)];
  if (!node) return [];
  const total = Object.values(node).reduce((t, m) => t + m.n, 0);
  return Object.entries(node)
    .map(([usi, m]) => ({ usi, ...m, share: m.n / total }))
    .sort((a, b) => b.n - a.n);
}

export function gamesAt(pos: Pos): number {
  return movesAt(pos).reduce((t, m) => t + m.n, 0);
}

/** Imported games, newest first by date (then by import order). */
export function storedGames(): StoredGame[] {
  return [...(data.list ?? [])].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || b.at - a.at);
}

export function setGameSide(h: number, me: 'sente' | 'gote' | undefined): void {
  const g = data.list?.find(x => x.h === h);
  if (g) g.me = me;
}

export function positionCount(): number {
  return Object.keys(data.tree).length;
}
