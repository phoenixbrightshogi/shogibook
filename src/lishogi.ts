// Reads games from the public lishogi API (https://lishogi.org/api#tag/Games).
// Used by the app (to sync your own games) and by scripts/import-lishogi.mjs.
// Imports nothing, so Node scripts can load it too.

export interface LishogiGame {
  id: string;
  rated: boolean;
  variant: string;
  perf?: string;
  createdAt: number;
  status: string;
  initialSfen?: string;
  players: Record<'sente' | 'gote', { user?: { name: string; id: string }; rating?: number; provisional?: boolean; aiLevel?: number }>;
  winner?: 'sente' | 'gote';
  moves?: string;
}

/** Statuses for games that never really started. */
const UNPLAYED = new Set(['created', 'started', 'aborted', 'noStart', 'unknownFinish', 'cheat']);

/** True for finished standard games from the normal starting position. */
export function usable(g: LishogiGame, minMoves = 6): boolean {
  if (g.variant !== 'standard' || g.initialSfen || UNPLAYED.has(g.status)) return false;
  return (g.moves?.split(' ').length ?? 0) >= minMoves;
}

export function winnerOf(g: LishogiGame): 'sente' | 'gote' | 'draw' | undefined {
  if (g.winner) return g.winner;
  return ['draw', 'stalemate', 'repetition', 'impasse27'].includes(g.status) ? 'draw' : undefined;
}

/**
 * Streams a user's games, newest first. Calls onGame for each one and
 * returns how many lines were read.
 */
export async function streamUserGames(
  username: string,
  opts: { since?: number; max?: number; rated?: boolean; signal?: AbortSignal },
  onGame: (g: LishogiGame) => void,
): Promise<number> {
  const q = new URLSearchParams({ moves: 'true', tags: 'false' });
  if (opts.since) q.set('since', String(opts.since));
  if (opts.max) q.set('max', String(opts.max));
  if (opts.rated !== undefined) q.set('rated', String(opts.rated));
  return streamGames(`https://lishogi.org/api/games/user/${encodeURIComponent(username)}?${q}`, opts.signal, onGame, `No lishogi user named "${username}".`);
}

/** Streams the games of an arena tournament. */
export function streamTournamentGames(id: string, onGame: (g: LishogiGame) => void): Promise<number> {
  return streamGames(`https://lishogi.org/api/tournament/${encodeURIComponent(id)}/games?moves=true`, undefined, onGame, `No tournament ${id}.`);
}

async function streamGames(url: string, signal: AbortSignal | undefined, onGame: (g: LishogiGame) => void, notFound: string): Promise<number> {
  const res = await fetch(url, { headers: { Accept: 'application/x-ndjson' }, signal });
  if (res.status === 404) throw new Error(notFound);
  if (res.status === 429) throw Object.assign(new Error('lishogi is rate limiting requests. Try again in a minute.'), { status: 429 });
  if (!res.ok || !res.body) throw new Error(`lishogi answered with HTTP ${res.status}.`);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (value) buf += decoder.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      n++;
      try { onGame(JSON.parse(line)); } catch { /* skip a malformed line */ }
    }
    if (done) break;
  }
  if (buf.trim()) { n++; try { onGame(JSON.parse(buf)); } catch { /* ignore */ } }
  return n;
}
