/**
 * Consecutive days with at least one review, counting back from today.
 * If nothing has been reviewed yet today, the streak is still alive and counts from yesterday.
 * Days are 'YYYY-MM-DD' strings already converted to the user's timezone.
 */
export function computeStreak(reviewDays: string[], today: string): number {
  const days = new Set(reviewDays);
  const cursor = new Date(`${today}T00:00:00Z`);
  if (!days.has(today)) cursor.setUTCDate(cursor.getUTCDate() - 1);
  let streak = 0;
  while (days.has(cursor.toISOString().slice(0, 10))) {
    streak++;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}
