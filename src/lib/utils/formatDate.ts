// src/lib/utils/formatDate.ts

/**
 * Unambiguous, locale-aware calendar date, e.g. "Jan 11, 2027" (en-US) or
 * "11 Jan 2027" (en-GB). Spelling out the month avoids the 1/11 vs 11/1
 * day/month ambiguity of numeric `toLocaleDateString()`.
 */
export function formatDisplayDate(
  value: string | number | Date,
  locale?: string | string[],
  timeZone?: string
): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    ...(timeZone ? { timeZone } : {}),
  }).format(date);
}

/** True when `value` is a valid date strictly before `now`. */
export function isPast(value: string | null | undefined, now: Date = new Date()): boolean {
  if (!value) return false;
  const t = new Date(value).getTime();
  return !Number.isNaN(t) && t < now.getTime();
}
