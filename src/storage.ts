// Everything is saved in this browser's localStorage. Users can export a
// backup file and import it on another device.
import type { Side } from './board';
import { emptyRepertoire, type Repertoire } from './repertoire';
import type { Notation } from './shogi';
import type { Srs } from './srs';

export type PieceSet = 'intl' | 'kanji';

export interface Settings {
  pieces: PieceSet;
  notation: Notation;
  showArrows: boolean;
  /** Show live engine analysis in the builder and explorer. */
  engineOn: boolean;
  /** Show engine scores in the move table. */
  evals: boolean;
  /** The user's rating, used to pick which players' moves count as the likely replies. */
  rating: number;
  /** Set once the first-visit setup has been finished. */
  setupDone?: boolean;
  /** The user's names in game records, comma separated, for game review. */
  playerNames: string;
  /** lishogi username whose games are imported, and when they were last synced (ms). */
  lishogiUser: string;
  lishogiSynced: number;
}

export interface Store {
  version: 1;
  sente: Repertoire;
  gote: Repertoire;
  settings: Settings;
  /** Castle trainer cards, keyed "castleId:side". */
  castles: Record<string, Srs>;
}

const KEY = 'shogibook:v1';

export function defaultStore(): Store {
  return {
    version: 1,
    sente: emptyRepertoire(),
    gote: emptyRepertoire(),
    settings: { pieces: 'intl', notation: 'western', showArrows: true, engineOn: false, evals: true, rating: 1500, playerNames: '', lishogiUser: '', lishogiSynced: 0 },
    castles: {},
  };
}

function normalize(raw: unknown): Store {
  const base = defaultStore();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<Store>;
  if (r.version !== 1) throw new Error('This backup file is from an unknown version of Shogibook.');
  return {
    version: 1,
    sente: r.sente?.positions ? r.sente : base.sente,
    gote: r.gote?.positions ? r.gote : base.gote,
    settings: { ...base.settings, ...(r.settings ?? {}) },
    castles: r.castles && typeof r.castles === 'object' ? r.castles : {},
  };
}

export function load(): Store {
  try {
    const text = localStorage.getItem(KEY);
    return text ? normalize(JSON.parse(text)) : defaultStore();
  } catch {
    return defaultStore();
  }
}

export function save(store: Store): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

export function exportBackup(store: Store): void {
  const blob = new Blob([JSON.stringify(store, null, 1)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `shogibook-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function readBackup(file: File): Promise<Store> {
  const text = await file.text();
  return normalize(JSON.parse(text));
}

export function repOf(store: Store, side: Side): Repertoire {
  return store[side];
}
