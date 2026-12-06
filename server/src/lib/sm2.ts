/**
 * SM-2 spaced-repetition scheduler (SuperMemo 2, P. Wozniak 1987),
 * adapted to the four-button rating scale used by most flashcard apps.
 *
 * Pure function: no I/O, so it is trivially unit-testable.
 */

export type Rating = 'again' | 'hard' | 'good' | 'easy';
export const RATINGS: readonly Rating[] = ['again', 'hard', 'good', 'easy'];

export interface SchedulingState {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  lapses: number;
}

export interface ScheduleResult extends SchedulingState {
  dueAt: Date;
}

/** Map our buttons onto SM-2's 0–5 quality scale. q < 3 counts as a failed recall. */
const QUALITY: Record<Rating, number> = { again: 2, hard: 3, good: 4, easy: 5 };

export const DEFAULT_EASE = 2.5;
export const MIN_EASE = 1.3;
export const MAX_INTERVAL_DAYS = 3650;
/** A forgotten card comes back in the same study session. */
export const RELEARN_MINUTES = 10;
/** "Easy" pushes the card further out than "Good". */
export const EASY_BONUS = 1.3;

const DAY_MS = 24 * 60 * 60 * 1000;
const round2 = (n: number) => Math.round(n * 100) / 100;

export function nextEase(ease: number, rating: Rating): number {
  const q = QUALITY[rating];
  const delta = 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02);
  return Math.max(MIN_EASE, round2(ease + delta));
}

export function schedule(state: SchedulingState, rating: Rating, now: Date = new Date()): ScheduleResult {
  const easeFactor = nextEase(state.easeFactor, rating);

  // Failed recall: start the card's learning over and show it again shortly.
  if (QUALITY[rating] < 3) {
    return {
      easeFactor,
      intervalDays: 0,
      repetitions: 0,
      lapses: state.lapses + 1,
      dueAt: new Date(now.getTime() + RELEARN_MINUTES * 60 * 1000),
    };
  }

  const repetitions = state.repetitions + 1;
  let intervalDays: number;
  if (repetitions === 1) intervalDays = 1;
  else if (repetitions === 2) intervalDays = 6;
  else intervalDays = Math.round(state.intervalDays * state.easeFactor);

  if (rating === 'easy') {
    intervalDays = Math.max(intervalDays + 1, Math.round(intervalDays * EASY_BONUS));
  }
  intervalDays = Math.min(Math.max(intervalDays, 1), MAX_INTERVAL_DAYS);

  return {
    easeFactor,
    intervalDays,
    repetitions,
    lapses: state.lapses,
    dueAt: new Date(now.getTime() + intervalDays * DAY_MS),
  };
}
