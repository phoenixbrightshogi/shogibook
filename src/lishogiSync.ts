// Imports the user's own games from lishogi.org into My games (IndexedDB),
// so they show up in the explorer and on the Review page.
import type { App } from './app';
import { addGame, saveExplorer } from './explorer';
import { streamUserGames, usable, winnerOf } from './lishogi';

const FIRST_SYNC_MAX = 500;

export async function syncLishogi(app: App, username: string, onProgress: (read: number) => void): Promise<{ added: number; read: number }> {
  const s = app.store.settings;
  const user = username.trim();
  const sameUser = user.toLowerCase() === s.lishogiUser.toLowerCase();
  const since = sameUser && s.lishogiSynced ? s.lishogiSynced - 3600000 : undefined;
  const started = Date.now();
  let added = 0;
  let read = 0;
  await streamUserGames(user, since ? { since } : { max: FIRST_SYNC_MAX }, g => {
    read++;
    if (read % 20 === 0) onProgress(read);
    if (!usable(g, 2)) return;
    const w = winnerOf(g);
    const ok = addGame({
      moves: g.moves!.split(' '),
      winner: w === 'draw' ? 'draw' : w,
      sente: g.players.sente.user?.name ?? (g.players.sente.aiLevel ? `AI level ${g.players.sente.aiLevel}` : 'Anonymous'),
      gote: g.players.gote.user?.name ?? (g.players.gote.aiLevel ? `AI level ${g.players.gote.aiLevel}` : 'Anonymous'),
      date: new Date(g.createdAt).toISOString().slice(0, 10),
    });
    if (ok) added++;
  });
  await saveExplorer();
  s.lishogiUser = user;
  s.lishogiSynced = started;
  const names = s.playerNames.split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
  if (!names.includes(user.toLowerCase())) s.playerNames = [s.playerNames.trim(), user].filter(Boolean).join(', ');
  app.persist();
  return { added, read };
}
