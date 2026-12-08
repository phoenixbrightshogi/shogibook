// Interactive board built on shogiground (GPL-3.0-or-later).
import { Shogiground } from 'shogiground';
import type { Api } from 'shogiground/api';
import type { DrawShape } from 'shogiground/draw';
import type { Key, Piece as SgPiece } from 'shogiground/types';
import { makeSfen } from 'shogiops/sfen';
import { checksSquareNames, shogigroundDropDests, shogigroundMoveDests, usiToSquareNames } from 'shogiops/compat';
import { parseSquareName, parseUsi } from 'shogiops/util';
import { pieceCanPromote, pieceForcePromote, promote, unpromote } from 'shogiops/position/util';
import type { Piece, Role, Square } from 'shogiops/types';
import { dropUsi, type Pos } from './shogi';

export type Side = 'sente' | 'gote';

export interface Arrow {
  /** A USI move for an arrow, or a single square such as "7h" for a circle. */
  usi: string;
  brush: 'primary' | 'alternative0' | 'alternative1' | 'alternative2';
  /** For a square: a faint piece drawn on it, such as a castle target. */
  piece?: { role: Role; color: Side };
}

export interface BoardOptions {
  onMove: (usi: string) => void;
}

export class Board {
  readonly el: HTMLElement;
  private ground: Api;
  private pos: Pos | undefined;

  constructor(opts: BoardOptions) {
    this.el = document.createElement('div');
    this.el.className = 'board-wrap';
    this.el.innerHTML = `
      <div class="hand hand-top-slot"></div>
      <div class="board-box"><div class="sg-board"></div></div>
      <div class="hand hand-bottom-slot"></div>`;
    const boardEl = this.el.querySelector<HTMLElement>('.sg-board')!;
    const top = this.el.querySelector<HTMLElement>('.hand-top-slot')!;
    const bottom = this.el.querySelector<HTMLElement>('.hand-bottom-slot')!;

    this.ground = Shogiground({
      animation: { duration: 180 },
      highlight: { lastDests: true, check: true },
      coordinates: { enabled: true },
      draggable: { enabled: true },
      drawable: { enabled: true },
      activeColor: undefined,
      movable: {
        free: false,
        events: {
          after: (orig: Key, dest: Key, prom: boolean) => opts.onMove(`${orig}${dest}${prom ? '+' : ''}`),
        },
      },
      droppable: {
        free: false,
        events: {
          after: (piece: SgPiece, key: Key) => opts.onMove(dropUsi(piece.role, key)),
        },
      },
      promotion: {
        promotesTo: (role: string) => promote('standard')(role as Role),
        unpromotesTo: (role: string) => unpromote('standard')(role as Role),
        movePromotionDialog: (orig: Key, dest: Key) => {
          const info = this.moveInfo(orig, dest);
          return !!info && info.canPromote && !info.mustPromote;
        },
        forceMovePromotion: (orig: Key, dest: Key) => !!this.moveInfo(orig, dest)?.mustPromote,
        dropPromotionDialog: () => false,
        forceDropPromotion: () => false,
      },
    }, { board: boardEl, hands: { top, bottom } });
  }

  private moveInfo(orig: Key, dest: Key) {
    if (!this.pos) return undefined;
    const from = parseSquareName(orig) as Square | undefined;
    const to = parseSquareName(dest) as Square | undefined;
    if (from === undefined || to === undefined) return undefined;
    const piece: Piece | undefined = this.pos.board.pieceAt(from);
    if (!piece) return undefined;
    const capture: Piece | undefined = this.pos.board.pieceAt(to);
    return {
      canPromote: pieceCanPromote('standard')(piece, from, to, capture),
      mustPromote: pieceForcePromote('standard')(piece, to),
    };
  }

  set(pos: Pos, o: { orientation: Side; interactive: boolean; lastUsi?: string; arrows?: Arrow[] }): void {
    this.pos = pos;
    const [board, turn, hands] = makeSfen(pos).split(' ');
    const turnColor: Side = turn === 'b' ? 'sente' : 'gote';
    this.ground.set({
      sfen: { board, hands },
      orientation: o.orientation,
      turnColor,
      activeColor: o.interactive ? turnColor : undefined,
      movable: { free: false, dests: o.interactive ? shogigroundMoveDests(pos) as Map<Key, Key[]> : new Map() },
      droppable: { free: false, dests: o.interactive ? shogigroundDropDests(pos) as Map<string, Key[]> as never : new Map() },
      lastDests: o.lastUsi ? (usiToSquareNames(o.lastUsi) as Key[]) : undefined,
      checks: pos.isCheck() ? (checksSquareNames(pos) as Key[]) : false,
      drawable: { autoShapes: this.shapes(pos, o.arrows ?? []) },
    });
  }

  setArrows(arrows: Arrow[]): void {
    if (this.pos) this.ground.setAutoShapes(this.shapes(this.pos, arrows));
  }

  private shapes(pos: Pos, arrows: Arrow[]): DrawShape[] {
    const out: DrawShape[] = [];
    for (const a of arrows) {
      if (/^[1-9][a-i]$/.test(a.usi)) {
        const key = a.usi as Key;
        out.push({ orig: key, dest: key, brush: a.brush, ...(a.piece ? { piece: { role: a.piece.role, color: a.piece.color, scale: 0.8 } } : {}) });
        continue;
      }
      const md = parseUsi(a.usi);
      if (!md) continue;
      const [orig, dest] = usiToSquareNames(a.usi) as Key[];
      if ('from' in md) {
        out.push({ orig, dest, brush: a.brush });
      } else {
        out.push({ orig: { role: md.role, color: pos.turn }, dest: orig, brush: a.brush });
      }
    }
    return out;
  }

  destroy(): void {
    this.ground.destroy();
  }
}
