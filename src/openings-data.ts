// Shogibook's starter opening library. Move orders are written by hand for
// Shogibook from widely known opening theory; they are a starting point,
// not a complete reference. Moves are in USI notation from the start position.
// Keep this file free of imports so scripts/check-openings.mjs can load it.

export type Category = 'Double Static Rook' | 'Static Rook vs Ranging Rook' | 'Ranging Rook (Sente)' | 'Traps and ideas' | 'Senpouzukan';

export interface Opening {
  id: string;
  name: string;
  japanese: string;
  category: Category;
  summary: string;
  moves: string;
  /** The engine's best line after the last move, shown as arrows for the plan. */
  plan?: string;
  /** Link to the original source, for lines imported from other sites. */
  source?: string;
  /** Name of that source, for the link text. */
  sourceName?: string;
  /** Sub-group within the category. */
  group?: string;
}

export const OPENINGS: Opening[] = [
  // ---------- Double Static Rook ----------
  {
    id: 'yagura',
    name: 'Yagura',
    japanese: '矢倉',
    category: 'Double Static Rook',
    summary: 'Both sides build the solid Yagura castle with silvers and golds in front of the king before any fighting starts.',
    moves: '7g7f 8c8d 7i6h 3c3d 6h7g 7a6b 5g5f 5c5d 3i4h 3a4b 6i7h 4a3b 5i6i 5a4a 2g2f 7c7d', plan: '2f2e 8a7c 3g3f 8d8e 2e2d 2c2d',
  },
  {
    id: 'kakugawari',
    name: 'Bishop Exchange',
    japanese: '角換わり',
    category: 'Double Static Rook',
    summary: 'The bishops are traded early. Both sides keep a bishop in hand, so every move must watch for bishop drops.',
    moves: '7g7f 8c8d 2g2f 3c3d 6i7h 4a3b 2f2e 2b8h+ 7i8h 3a2b 3i4h 2b3c', plan: '3g3f 4c4d 5i6h 9c9d 4h3g 6a5b',
  },
  {
    id: 'aigakari',
    name: 'Double Wing Attack',
    japanese: '相掛かり',
    category: 'Double Static Rook',
    summary: 'Both rooks push their pawns straight ahead and trade them early. Sharp, open play with rooks active from the start.',
    moves: '2g2f 8c8d 2f2e 8d8e 6i7h 4a3b 2e2d 2c2d 2h2d P*2c 2d2f 8e8f 8g8f 8b8f P*8g 8f8d 5i5h 3c3d', plan: '7g7f 7a7b 3i3h 5a5b 1g1f 9c9d',
  },
  {
    id: 'yokofudori',
    name: 'Side Pawn Capture',
    japanese: '横歩取り',
    category: 'Double Static Rook',
    summary: 'After the rook pawns are traded, Sente\'s rook takes the pawn on 3d from the side, starting a sharp tactical fight.',
    moves: '7g7f 3c3d 2g2f 8c8d 2f2e 8d8e 6i7h 4a3b 2e2d 2c2d 2h2d 8e8f 8g8f 8b8f 2d3d 2b3c 3d3f', plan: '8f8d 3f2f 3a2b P*8g 5a5b 3i3h',
  },

  // ---------- Static Rook vs Ranging Rook (Gote ranges) ----------
  {
    id: 'vs-shikenbisha',
    name: 'Static Rook vs Fourth File Rook',
    japanese: '対四間飛車',
    category: 'Static Rook vs Ranging Rook',
    summary: 'Gote swings the rook to the fourth file and builds a Mino castle. Sente keeps the rook on 2h and castles on the left.',
    moves: '7g7f 3c3d 2g2f 4c4d 3i4h 8b4b 5i6h 5a6b 6h7h 6b7b 5g5f 7b8b 4h5g 7a7b 9g9f 9c9d', plan: '4i5h 3a3b 8g8f 3b4c 8h7g 6c6d',
  },
  {
    id: 'vs-sangenbisha',
    name: 'Static Rook vs Third File Rook',
    japanese: '対三間飛車',
    category: 'Static Rook vs Ranging Rook',
    summary: 'Gote moves the rook to the third file, aiming at Sente\'s left side. Sente castles to the left and prepares a rook pawn push.',
    moves: '7g7f 3c3d 2g2f 4c4d 2f2e 2b3c 5i6h 8b7b 6h7h 7c7d 3i4h 5a6b 5g5f 7d7e', plan: '8h5e 7a8b 7f7e 7b7e P*7g 7e7b',
  },
  {
    id: 'vs-nakabisha',
    name: 'Static Rook vs Central Rook',
    japanese: '対中飛車',
    category: 'Static Rook vs Ranging Rook',
    summary: 'Gote puts the rook in the center behind the 5th file pawn. Sente must watch for a quick central push.',
    moves: '7g7f 3c3d 2g2f 5c5d 2f2e 8b5b 5i6h 5a6b 6h7h 6b7b 3i4h 7b8b 2e2d 2c2d', plan: '2h2d 4a3b 9g9f 9c9d 2d2h 2b8h+',
  },
  {
    id: 'vs-gokigen',
    name: 'Static Rook vs Gokigen Central Rook',
    japanese: '対ゴキゲン中飛車',
    category: 'Static Rook vs Ranging Rook',
    summary: 'Gote keeps the bishop diagonal open and pushes the center pawn to 5e early, then moves the rook to the center.',
    moves: '7g7f 3c3d 2g2f 5c5d 2f2e 5d5e 5i6h 8b5b 6h7h 5a6b 2e2d 2c2d', plan: '2h2d 4a3b 3i4h 3a4b 4i5h 6b7b',
  },
  {
    id: 'vs-mukaibisha',
    name: 'Static Rook vs Opposing Rook',
    japanese: '対向かい飛車',
    category: 'Static Rook vs Ranging Rook',
    summary: 'Gote moves the rook to the second file, directly opposing Sente\'s rook, to defend against the rook pawn attack.',
    moves: '7g7f 3c3d 2g2f 4c4d 2f2e 2b3c 5i6h 8b2b 6h7h 5a6b 9g9f 9c9d', plan: '3i4h 3a4b 4g4f 7a7b 4h4g 6b7a',
  },

  // ---------- Ranging Rook as Sente ----------
  {
    id: 'shikenbisha',
    name: 'Fourth File Rook',
    japanese: '四間飛車',
    category: 'Ranging Rook (Sente)',
    summary: 'Sente swings the rook to the sixth file (the fourth from Sente\'s left) and castles the king to the right in a Mino.',
    moves: '7g7f 3c3d 6g6f 8c8d 2h6h 8d8e 8h7g 7a6b 5i4h 5a4b 4h3h 4b3b 3h2h 6a5b 3i3h 3a4b 1g1f 1c1d', plan: '7i7h 4c4d 7h6g 5c5d 6g5f 4b4c',
  },
  {
    id: 'sangenbisha',
    name: 'Third File Rook',
    japanese: '三間飛車',
    category: 'Ranging Rook (Sente)',
    summary: 'Sente moves the rook to the seventh file, backing up the 7th file pawn, and castles on the right.',
    moves: '7g7f 3c3d 2h7h 8c8d 5i4h 7a6b 4h3h 5a4b 3h2h 4b3b 3i3h 6a5b 7f7e 8d8e', plan: '7h7f 2b8h+ 7i8h 6c6d 1g1f 1c1d',
  },
  {
    id: 'nakabisha',
    name: 'Central Rook',
    japanese: '中飛車',
    category: 'Ranging Rook (Sente)',
    summary: 'Sente pushes the center pawn and moves the rook to the fifth file, aiming at the middle of Gote\'s camp.',
    moves: '5g5f 8c8d 7g7f 8d8e 8h7g 3c3d 2h5h 7a6b 5i4h 5a4b 4h3h 4b3b 3h2h 6a5b 3i3h 3a4b 6g6f 5c5d', plan: '1g1f 1c1d 7i6h 4c4d 4g4f 4b4c',
  },
  {
    id: 'ishida',
    name: 'Quick Ishida',
    japanese: '早石田',
    category: 'Ranging Rook (Sente)',
    summary: 'Sente pushes the 7th file pawn twice and moves the rook behind it, aiming for a fast attack on the left.',
    moves: '7g7f 3c3d 7f7e 8c8d 2h7h 8d8e 5i4h 7a6b 4h3h 5a4b 3h2h 4b3b 7h7f 1c1d', plan: '1g1f 2b8h+ 7i8h 3a4b 8i7g 4b3c',
  },
];
