// src/lib/utils/activity.ts
//
// One place that turns daily_activity rows into everything the streak UI
// shows (streak, today's count, last 7 days, month calendar, last active day),
// so those views can't disagree with each other.
//
// Time zones: rows come from get_note_activity(), which buckets notes in the
// device's IANA time zone, so every key here is a *local* YYYY-MM-DD and
// "today" is today on the user's own calendar. Build and read dates with local
// getters (getDate, setDate, …); never parse a key with new Date('YYYY-MM-DD'),
// which means UTC midnight and lands on the previous day west of UTC.

import { dateKey } from './dashboard';

export interface ActivityRow {
  date: string;
  notes_count: number;
  streak_days?: number | null;
}

export interface ActivityDay {
  /** Local YYYY-MM-DD */
  date: string;
  count: number;
}

export interface ActivitySummary {
  currentStreak: number;
  todayCount: number;
  /** Most recent local day with at least one note, within the rows given. */
  lastActiveDate: string | null;
  /** The 7 days ending today (oldest first), zero-filled. */
  last7Days: ActivityDay[];
  last7DaysTotal: number;
}

/** Days to fetch so the summary, the 7-day chart and the month calendar share one query. */
export function activityRange(now: Date): { startDate: string; endDate: string } {
  const sixDaysAgo = addDays(startOfDay(now), -6);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const start = sixDaysAgo < monthStart ? sixDaysAgo : monthStart;
  return { startDate: dateKey(start), endDate: dateKey(now) };
}

/** Map of local day key → notes that day (only days with notes). */
export function activityByDate(rows: ActivityRow[]): Map<string, ActivityRow> {
  const map = new Map<string, ActivityRow>();
  for (const row of rows) {
    if (row.notes_count > 0) map.set(normalizeKey(row.date), row);
  }
  return map;
}

export function summarizeActivity(rows: ActivityRow[], now: Date): ActivitySummary {
  const byDate = activityByDate(rows);
  const today = startOfDay(now);
  const todayKey = dateKey(today);

  const last7Days: ActivityDay[] = [];
  for (let i = 6; i >= 0; i--) {
    const key = dateKey(addDays(today, -i));
    last7Days.push({ date: key, count: byDate.get(key)?.notes_count ?? 0 });
  }

  let lastActiveDate: string | null = null;
  for (const key of byDate.keys()) {
    if (key <= todayKey && (!lastActiveDate || key > lastActiveDate)) lastActiveDate = key;
  }

  return {
    currentStreak: computeStreak(byDate, today),
    todayCount: byDate.get(todayKey)?.notes_count ?? 0,
    lastActiveDate,
    last7Days,
    last7DaysTotal: last7Days.reduce((sum, d) => sum + d.count, 0),
  };
}

/**
 * A streak is alive while the latest note was today or yesterday: you still
 * have until the end of today to extend it. Count consecutive active days back
 * from there, and trust the trigger's streak_days for the anchor day when it
 * reaches further back than the rows we fetched.
 */
function computeStreak(byDate: Map<string, ActivityRow>, today: Date): number {
  let anchor = today;
  if (!byDate.has(dateKey(anchor))) {
    anchor = addDays(today, -1);
    if (!byDate.has(dateKey(anchor))) return 0;
  }

  let counted = 0;
  for (let d = anchor; byDate.has(dateKey(d)); d = addDays(d, -1)) counted++;

  const stored = byDate.get(dateKey(anchor))?.streak_days ?? 0;
  return Math.max(counted, stored);
}

/**
 * Copy for the "Your Progress" card. Distinguishes "never/long ago" from
 * "your streak just reset" so it can't claim there's been no recent activity
 * while the chart and calendar show some.
 */
export function streakMessage(summary: ActivitySummary, now: Date, locale?: string): string {
  const { currentStreak, todayCount, lastActiveDate } = summary;
  const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

  if (currentStreak > 0 && todayCount > 0) {
    return `Great job! You've kept your learning streak going for ${days(currentStreak)}.`;
  }
  if (currentStreak > 0) {
    return `You have a ${days(currentStreak)} streak going. Don't break the chain: create a note today!`;
  }
  if (lastActiveDate && lastActiveDate >= dateKey(addDays(startOfDay(now), -6))) {
    return `Your streak reset. You last added a note on ${formatDayKey(lastActiveDate, locale)}. Start a new one today!`;
  }
  return "You haven't created any notes recently. Start your streak today!";
}

/** "Dec 3" for a local day key. */
export function formatDayKey(key: string, locale?: string, opts?: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', ...opts }).format(parseDayKey(key));
}

/** Local midnight of a YYYY-MM-DD key. */
export function parseDayKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** Calendar-day arithmetic in local time (DST-safe: 23/25-hour days still count as one). */
export function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function normalizeKey(date: string): string {
  return date.split('T')[0];
}
