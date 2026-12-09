// Built-in opening statistics shipped with the site (public/data/*.json),
// made by scripts/import-shogidb2.mjs and scripts/import-floodgate.mjs.
// Loaded on first use so they do not slow down the first page load.
import type { ExplorerMove } from './explorer';
import { loadMistakes } from './mistakes';
import { posKey, type Pos } from './shogi';

export type DbId = 'pro' | 'engine' | 'lishogi' | 'club' | 'amateur';

export const DBS: Record<DbId, { name: string; short: string; about: string }> = {
  pro: {
    name: 'Pro games',
    short: 'Pros',
    about: 'Recent professional tournament games (title matches, league and knockout events, men\'s and women\'s), collected from shogidb2.com.',
  },
  engine: {
    name: 'Engine games',
    short: 'Engines',
    about: 'Games between strong shogi engines on Floodgate (both rated 3800 or more) over the past six months.',
  },
  lishogi: {
    name: 'Lishogi games',
    short: 'Lishogi',
    about: 'Rated games on lishogi.org played by the top of the leaderboard, where both players are rated 1500 or more. Updated every week.',
  },
  club: {
    name: 'Under 1500',
    short: '<1500',
    about: 'Rated games on lishogi.org where both players are rated under 1500. Moves these players often get wrong are marked "! Common mistake". Updated every week.',
  },
  amateur: {
    name: 'Amateur games',
    short: 'Amateurs',
    about: 'Public games between amateur players.',
  },
};

/** Optional databases only appear once their file has been published. */
export function dbAvailable(id: DbId): boolean {
  return id === 'pro' || id === 'engine' || !!loaded.get(id);
}

interface DbFile {
  source: string;
  built: string;
  games: number;
  depth: number;
  minGames: number;
  tree: Record<string, Record<string, [number, number, number]>>;
}

const loaded = new Map<DbId, DbFile | null>();
const loading = new Map<DbId, Promise<DbFile | null>>();

export function loadDb(id: DbId): Promise<DbFile | null> {
  if (loaded.has(id)) return Promise.resolve(loaded.get(id)!);
  let p = loading.get(id);
  if (!p) {
    p = fetch(`data/${id === 'club' ? 'lishogi-club' : id}.json`, { cache: 'no-cache' })
      .then(r => (r.ok ? r.json() as Promise<DbFile> : null))
      .catch(() => null)
      .then(d => { loaded.set(id, d); return d; });
    loading.set(id, p);
  }
  return p;
}

/** Loads every database; resolves when all are ready (missing ones are skipped). */
export function loadAllDbs(): Promise<unknown> {
  return Promise.all([...(Object.keys(DBS) as DbId[]).map(loadDb), loadMistakes()]);
}

export function dbInfo(id: DbId): DbFile | null | undefined {
  return loaded.get(id);
}

export function dbMovesAt(id: DbId, pos: Pos): ExplorerMove[] {
  const node = loaded.get(id)?.tree[posKey(pos)];
  if (!node) return [];
  const entries = Object.entries(node);
  const total = entries.reduce((t, [, s]) => t + s[0], 0);
  return entries
    .map(([usi, [n, s, g]]) => ({ usi, n, s, g, share: n / total }))
    .sort((a, b) => b.n - a.n);
}
