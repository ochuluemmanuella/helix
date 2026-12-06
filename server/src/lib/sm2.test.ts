import { describe, expect, it } from 'vitest';
import { DEFAULT_EASE, MIN_EASE, RELEARN_MINUTES, SchedulingState, schedule } from './sm2';

const fresh: SchedulingState = { easeFactor: DEFAULT_EASE, intervalDays: 0, repetitions: 0, lapses: 0 };
const now = new Date('2026-01-01T09:00:00Z');
const DAY = 24 * 60 * 60 * 1000;

describe('SM-2 scheduler', () => {
  it('schedules a new card 1 day out on "good"', () => {
    const r = schedule(fresh, 'good', now);
    expect(r.intervalDays).toBe(1);
    expect(r.repetitions).toBe(1);
    expect(r.easeFactor).toBe(2.5);
    expect(r.dueAt.getTime()).toBe(now.getTime() + DAY);
  });

  it('follows the 1 → 6 → interval×ease progression', () => {
    const r1 = schedule(fresh, 'good', now);
    const r2 = schedule(r1, 'good', now);
    const r3 = schedule(r2, 'good', now);
    expect(r2.intervalDays).toBe(6);
    expect(r3.intervalDays).toBe(15); // 6 × 2.5
  });

  it('resets a forgotten card and brings it back within the session', () => {
    const learned = { easeFactor: 2.5, intervalDays: 15, repetitions: 3, lapses: 0 };
    const r = schedule(learned, 'again', now);
    expect(r.repetitions).toBe(0);
    expect(r.intervalDays).toBe(0);
    expect(r.lapses).toBe(1);
    expect(r.easeFactor).toBeCloseTo(2.18);
    expect(r.dueAt.getTime()).toBe(now.getTime() + RELEARN_MINUTES * 60 * 1000);
  });

  it('lowers ease on "hard" and raises it on "easy"', () => {
    expect(schedule(fresh, 'hard', now).easeFactor).toBeCloseTo(2.36);
    expect(schedule(fresh, 'easy', now).easeFactor).toBeCloseTo(2.6);
  });

  it('gives "easy" a longer interval than "good"', () => {
    const state = { easeFactor: 2.5, intervalDays: 6, repetitions: 2, lapses: 0 };
    expect(schedule(state, 'easy', now).intervalDays).toBeGreaterThan(schedule(state, 'good', now).intervalDays);
    expect(schedule(fresh, 'easy', now).intervalDays).toBe(2);
  });

  it('never lets ease drop below the minimum', () => {
    let state: SchedulingState = fresh;
    for (let i = 0; i < 20; i++) state = schedule(state, 'again', now);
    expect(state.easeFactor).toBe(MIN_EASE);
  });

  it('does not mutate the input state', () => {
    const input = { ...fresh };
    schedule(input, 'good', now);
    expect(input).toEqual(fresh);
  });
});
