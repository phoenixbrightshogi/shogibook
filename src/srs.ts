// Spaced repetition scheduling, a simplified SM-2.
export interface Srs {
  /** Epoch ms when the move is next due. 0 means new, never trained. */
  due: number;
  /** Current interval in days. */
  interval: number;
  ease: number;
  reps: number;
  lapses: number;
}

const DAY = 24 * 60 * 60 * 1000;
const RETRY_DELAY = 10 * 60 * 1000;

export function newSrs(): Srs {
  return { due: 0, interval: 0, ease: 2.5, reps: 0, lapses: 0 };
}

export function isDue(s: Srs, now = Date.now()): boolean {
  return s.due <= now;
}

export function isNew(s: Srs): boolean {
  return s.reps === 0 && s.lapses === 0 && s.due === 0;
}

export function grade(s: Srs, correct: boolean, now = Date.now()): Srs {
  if (!correct) {
    return { ...s, reps: 0, lapses: s.lapses + 1, interval: 0, ease: Math.max(1.3, s.ease - 0.2), due: now + RETRY_DELAY };
  }
  const reps = s.reps + 1;
  const interval = reps === 1 ? 1 : reps === 2 ? 3 : Math.round(s.interval * s.ease);
  return { ...s, reps, interval, ease: Math.min(3, s.ease + 0.05), due: now + interval * DAY };
}

export function describeDue(s: Srs, now = Date.now()): string {
  if (isNew(s)) return 'New';
  if (s.due <= now) return 'Due';
  const days = (s.due - now) / DAY;
  if (days < 1) return 'Later today';
  if (days < 2) return 'Tomorrow';
  return `In ${Math.round(days)} days`;
}
