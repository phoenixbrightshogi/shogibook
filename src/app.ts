import type { Side } from './board';
import type { Store } from './storage';

export interface App {
  store: Store;
  persist(): void;
  go(hash: string): void;
  applySettings(): void;
}

export interface View {
  el: HTMLElement;
  destroy?(): void;
}

export interface Route {
  parts: string[];
  params: URLSearchParams;
}

export const SIDES: Side[] = ['sente', 'gote'];

export function sideName(side: Side): string {
  return side === 'sente' ? 'Sente' : 'Gote';
}

export function sideMark(side: Side): string {
  return side === 'sente' ? '☗' : '☖';
}

export function parseSide(s: string | undefined): Side | undefined {
  return s === 'sente' || s === 'gote' ? s : undefined;
}

export function lineParam(line: string[]): string {
  return line.length ? `?line=${line.join(',')}` : '';
}
