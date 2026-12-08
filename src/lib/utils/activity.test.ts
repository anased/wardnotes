import { activityRange, summarizeActivity, streakMessage, formatDayKey } from './activity';

const row = (date: string, notes_count = 1, streak_days = 1) => ({ date, notes_count, streak_days });

describe('activityRange', () => {
  it('covers both the month so far and the last 7 days', () => {
    expect(activityRange(new Date(2026, 11, 7, 10))).toEqual({ startDate: '2026-12-01', endDate: '2026-12-07' });
    expect(activityRange(new Date(2026, 11, 3, 10))).toEqual({ startDate: '2026-11-27', endDate: '2026-12-03' });
  });
});

describe('summarizeActivity', () => {
  // The reported case: Monday Dec 7, notes on Tue Dec 1 and Thu Dec 3 only.
  const now = new Date(2026, 11, 7, 15);
  const rows = [row('2026-12-01'), row('2026-12-03', 2)];

  it('shows recent activity in the 7-day window even across a week boundary', () => {
    const s = summarizeActivity(rows, now);
    expect(s.last7Days.map((d) => d.date)).toEqual([
      '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07',
    ]);
    expect(s.last7Days.filter((d) => d.count > 0).map((d) => d.date)).toEqual(['2026-12-01', '2026-12-03']);
    expect(s.last7DaysTotal).toBe(3);
    expect(s.currentStreak).toBe(0);
    expect(s.lastActiveDate).toBe('2026-12-03');
  });

  it('says the streak reset instead of claiming no recent notes', () => {
    expect(streakMessage(summarizeActivity(rows, now), now, 'en-US')).toBe(
      'Your streak reset. You last added a note on Dec 3. Start a new one today!'
    );
  });

  it('keeps a streak alive through yesterday', () => {
    const s = summarizeActivity([row('2026-12-05', 1, 1), row('2026-12-06', 1, 2)], now);
    expect(s.currentStreak).toBe(2);
    expect(s.todayCount).toBe(0);
    expect(streakMessage(s, now)).toMatch(/2 days streak going/);
  });

  it('counts today and trusts stored streak_days beyond the fetched range', () => {
    const s = summarizeActivity([row('2026-12-06', 1, 40), row('2026-12-07', 3, 41)], now);
    expect(s.currentStreak).toBe(41);
    expect(s.todayCount).toBe(3);
  });

  it('accepts timestamp-shaped dates', () => {
    const s = summarizeActivity([{ date: '2026-12-07T00:00:00+00:00', notes_count: 1 }], now);
    expect(s.todayCount).toBe(1);
  });

  it('treats a late-evening "now" as still today on the local calendar', () => {
    const lateEvening = new Date(2026, 11, 7, 23, 30);
    const s = summarizeActivity([row('2026-12-07', 1, 3)], lateEvening);
    expect(s.todayCount).toBe(1);
    expect(s.currentStreak).toBe(3);
  });

  it('counts calendar days across a DST change', () => {
    // US DST ends Nov 1 2026; every zone still sees 7 distinct days.
    const s = summarizeActivity([], new Date(2026, 10, 4, 12));
    expect(s.last7Days.map((d) => d.date)).toEqual([
      '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04',
    ]);
  });

  it('falls back to the generic copy when nothing happened in the last week', () => {
    const s = summarizeActivity([row('2026-11-20')], now);
    expect(streakMessage(s, now)).toMatch(/haven't created any notes recently/);
  });
});

describe('formatDayKey', () => {
  it('does not shift the day in any time zone', () => {
    expect(formatDayKey('2026-12-01', 'en-US')).toBe('Dec 1');
  });
});
