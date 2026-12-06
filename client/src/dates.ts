// Date helpers that work in the browser's LOCAL time. (toISOString() is UTC and can shift the day.)

const pad = (n: number) => String(n).padStart(2, '0');

export const toYmd = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function parseYmd(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export const addDays = (d: Date, n: number): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Monday of the week containing `d`. */
export function startOfWeek(d: Date): Date {
  const mondayOffset = (d.getDay() + 6) % 7;
  return addDays(d, -mondayOffset);
}

/** "Mon 7 Dec" */
export function formatDay(ymd: string): string {
  return parseYmd(ymd).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

/** "7 Dec – 13 Dec" */
export function formatRange(start: Date): string {
  const f = (d: Date) => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  return `${f(start)} – ${f(addDays(start, 6))}`;
}

/** Friendly label for when a completed task is next due for revision. */
export function revisionLabel(reviewDueAt: string): string {
  const diffMs = new Date(reviewDueAt).getTime() - Date.now();
  if (diffMs <= 0) return 'Revision due';
  const hours = diffMs / 36e5;
  if (hours < 1) return `Revise in ${Math.ceil(hours * 60)} min`;
  if (hours < 24) return `Revise in ${Math.round(hours)} h`;
  const days = Math.round(hours / 24);
  return `Revise in ${days} day${days === 1 ? '' : 's'}`;
}
