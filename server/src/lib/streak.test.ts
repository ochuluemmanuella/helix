import { describe, expect, it } from 'vitest';
import { computeStreak } from './streak';

describe('computeStreak', () => {
  it('is 0 with no reviews', () => {
    expect(computeStreak([], '2026-03-10')).toBe(0);
  });

  it('counts consecutive days ending today', () => {
    expect(computeStreak(['2026-03-10', '2026-03-09', '2026-03-08'], '2026-03-10')).toBe(3);
  });

  it('keeps the streak alive if today has no reviews yet', () => {
    expect(computeStreak(['2026-03-09', '2026-03-08'], '2026-03-10')).toBe(2);
  });

  it('stops at the first gap', () => {
    expect(computeStreak(['2026-03-10', '2026-03-08', '2026-03-07'], '2026-03-10')).toBe(1);
  });

  it('works across month boundaries', () => {
    expect(computeStreak(['2026-03-01', '2026-02-28', '2026-02-27'], '2026-03-01')).toBe(3);
  });
});
