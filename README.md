# Shogibook

Build your shogi opening repertoire and memorize it with spaced repetition.

- **Build** a repertoire for Sente and for Gote by playing moves on the board. Transpositions merge automatically, and each move can have a note.
- **Train** with spaced repetition. Shogibook plays the opponent's replies and you play your moves from memory. Moves you miss come back sooner.
- **Library** of common openings (Yagura, Bishop Exchange, Double Wing Attack, Side Pawn Capture, Static Rook vs Ranging Rook, Fourth File Rook, Third File Rook, Central Rook and Quick Ishida). Add any line to your repertoire with one click. The library also holds the opening lines from [Senpouzukan](http://www.shogi-chess.net/senpouzukan/), grouped by chapter, and those moves appear as book moves in the builder.
- **Opening names**: the builder, explorer and trainer name the opening you are in, from the library lines or, once you leave them, from where the rooks stand.
- **Game review**: like Chessbook, each imported game is compared with your repertoire. Shogibook shows where you left your repertoire, where the opponent played a reply you have not prepared, and where your preparation ended. **Find opening mistakes** runs the engine over your opening moves, and **Correct it** adds the engine's move to your repertoire. Set your name(s) on the Review page so Shogibook knows which side you played.
- **Castle trainer**: build each of 27 castles (from the lishogi study "Shogi Castles") from the starting position as Sente or Gote, with spaced repetition. Hints show where the remaining pieces go.
- **Traps and ideas**: lines from the lishogi study "Opening theory and traps" are in the library and appear as book moves.
- **Pro and engine statistics**: the Explorer and the builder show how often each move was played in recent professional tournament games (from shogidb2.com) and in games between strong engines on Floodgate, with Sente and Gote win rates. Training uses these numbers to pick realistic opponent replies. Rebuild them with `node scripts/import-shogidb2.mjs` and `node scripts/import-floodgate.mjs`. To add an **Amateur games** source, run `node scripts/import-games-folder.mjs <folder of KIF/CSA files>`, which writes `public/data/amateur.json`; the tab appears once that file is published; only aggregated move counts are published, not individual games or player names.
- **Lishogi games**: the Explorer and the builder also show what is played in rated games on [lishogi.org](https://lishogi.org) by the top 200 players on the leaderboard (both players rated 1500 or more, past year). The GitHub Actions workflow `.github/workflows/update-lishogi.yml` rebuilds `public/data/lishogi.json` every Monday through the [lishogi API](https://lishogi.org/api#tag/Games), commits it and publishes the site. Run it by hand from the Actions tab, or locally with `node scripts/import-lishogi.mjs`.
- **Under 1500 and common mistakes**: a second lishogi source shows what players rated under 1500 play. Like Chessbook, moves these players often get wrong are marked **! Common mistake** in the builder, explorer and trainer, with why the move is bad (the piece it loses, the promotion or mate it allows, or how much the engine says it gives away), the better move, and the move that punishes it. `scripts/find-mistakes.mjs` checks the common under-1500 moves with the engine every week and writes `public/data/mistakes.json`.
- **Castle matchups**: the castle trainer has the opponent build a castle of their own, using a build order from a real professional game, so you learn to read their rook and answer with the right castle. A "Which castle against what" tab lists the castles pros built against each rook strategy and each castle, with how often and how they scored. `node scripts/build-castle-stats.mjs` reads the cached shogidb2 games and writes `public/data/castles.json`.
- **Setup tutorial**: on a first visit, four questions (rating, side, static or ranging rook, first opening) add a first line to the repertoire and point to the castle to learn with it.
- **Import from lishogi**: on the Review page, enter your lishogi username to import your games (the last 500 the first time, then only new ones). They go to My games and are reviewed against your repertoire.
- **My games explorer**: import your own KIF or CSA game records (files or a whole folder; UTF-8 or Shift_JIS). Shogibook counts how often each move was played and who won, then shows those numbers in the builder, flags common replies you have no answer for, and plays the opponent's most common replies more often in training. The games and statistics stay on your device in IndexedDB; nothing is uploaded.
- **Engine**: the YaneuraOu engine (the same engine lishogi uses) runs in your browser. Turn it on in the builder or the explorer to see its top three lines and click one to play it. **Check my moves** in the builder flags repertoire moves that lose ground, and **Check these moves** in the explorer grades the moves played in your imported games (Inaccuracy, Mistake or Blunder, with the engine's preferred move).
- **Gaps** on the home page show common replies from your games and library replies you have no answer for, and lines that stop after the opponent's move.
- **Import** KIF game records or USI move lists.
- **Pieces**: switch between kanji (Ryoko) and Shogibook's international set, which shows how each piece moves.
- **Notation**: Western (P-76) or Japanese (７六歩).

Everything runs in the browser. There is no server and no account: your repertoire is saved in your browser's local storage. Use **Settings > Export backup** to keep a copy or move it to another device.

## Development

Requires Node.js 22 or newer.

```sh
npm install
npm run dev        # local dev server at http://localhost:5173
npm run build      # production build in dist/
node scripts/check-openings.mjs   # checks every library line is legal
node scripts/check-games.mjs      # checks the KIF and CSA readers
node scripts/gen-pieces.mjs       # regenerates piece SVGs and piece CSS
```

### Project layout

| Path | Contents |
| --- | --- |
| `src/main.ts` | App shell and hash router |
| `src/views/` | Home, Build, Train, Library and Settings screens |
| `src/board.ts` | Board wrapper around shogiground |
| `src/shogi.ts` | Rules, notation and KIF/USI import helpers around shogiops |
| `src/repertoire.ts` | Repertoire graph: add, delete, notes, stats |
| `src/srs.ts` | Spaced repetition scheduling (simplified SM-2) |
| `src/coverage.ts` | Gap finder |
| `src/games.ts` | KIF and CSA game readers |
| `src/explorer.ts` | Opening statistics from imported games, stored in IndexedDB |
| `src/engine.ts` | USI wrapper around the YaneuraOu WebAssembly engine |
| `src/enginePanel.ts`, `src/review.ts` | Live analysis box and move checks |
| `src/openings-data.ts` | Opening library lines (USI) |
| `src/databases.ts` | Loads the built-in pro and engine statistics from `public/data/` |
| `src/lishogi.ts`, `src/lishogiSync.ts` | Reads games from the lishogi API |
| `scripts/import-*.mjs` | Importers for Senpouzukan, shogidb2, Floodgate, lishogi and folders of game files |
| `scripts/copy-engine.mjs` | Copies the engine and coi-serviceworker into `public/` before dev and build |
| `scripts/gen-pieces.mjs` | Draws the international piece set and builds both piece stylesheets |

### Adding openings

Add an entry to `src/openings-data.ts` with the moves in USI notation from the starting position, then run `node scripts/check-openings.mjs` to confirm the line is legal.

## Free hosting on GitHub Pages

1. Create a public GitHub repository and push this project to its `main` branch.
2. In the repository, open **Settings > Pages** and set **Source** to **GitHub Actions**.
3. The workflow in `.github/workflows/deploy.yml` builds and publishes the site on every push to `main`. The site appears at `https://<your-username>.github.io/<repository-name>/`.

The engine needs `SharedArrayBuffer`, which browsers only allow on cross-origin isolated pages. GitHub Pages cannot send the needed headers, so `coi-serviceworker` adds them: the first visit reloads the page once.

## License and credits

Shogibook is free software under the GNU General Public License v3.0 or later. See [LICENSE](LICENSE).

- Board: [shogiground](https://github.com/WandererXII/shogiground) by WandererXII (GPL-3.0-or-later)
- Rules and notation: [shogiops](https://github.com/WandererXII/shogiops) by WandererXII, based on chessops by Niklas Fiekas (GPL-3.0-or-later)
- Engine: [YaneuraOu](https://github.com/yaneurao/YaneuraOu) with the SuishoPetite evaluation, WebAssembly build [@mizarjp/yaneuraou.k-p](https://www.npmjs.com/package/@mizarjp/yaneuraou.k-p) (GPL-3.0)
- Cross-origin isolation on static hosts: [coi-serviceworker](https://github.com/gzuidhof/coi-serviceworker) by Guido Zuidhof (MIT)
- Kanji pieces: Ryoko_1Kanji, shipped with shogiground
- International pieces: drawn for Shogibook in `scripts/gen-pieces.mjs`

Castle diagrams and trap lines come from the public lishogi studies [Shogi Castles](https://lishogi.org/study/x2I2HtA5) and [Opening theory and traps](https://lishogi.org/study/Jg5YbMlt), imported with `node scripts/import-lishogi-studies.mjs`. Only positions, moves, chapter names and short verdicts are used; each item links to its chapter.

Pro statistics are built from game records on [shogidb2.com](https://shogidb2.com/), engine statistics from [Floodgate](https://wdoor.c.u-tokyo.ac.jp/shogi/), and lishogi statistics from the [lishogi API](https://lishogi.org/api). All are reduced to move counts and results per position.

Senpouzukan lines: the moves (only) come from [Senpouzukan](http://www.shogi-chess.net/senpouzukan/) by Chidorigin (千鳥銀), imported with `node scripts/import-senpouzukan.mjs`. Game records are not protected by copyright in Japan (Osaka District Court, January 2024). The commentary text is the author's and is not copied; each line links to its chapter.

Opening lines in the library were written for Shogibook from widely known opening theory. They are a starting point, not a complete reference.
