import {
  buildWeek,
  countThisWeek,
  dateKey,
  previewText,
  reviewMinutes,
  startOfWeek,
} from './dashboard';

describe('reviewMinutes', () => {
  it('estimates about 25 seconds a card', () => {
    expect(reviewMinutes(0)).toBe(0);
    expect(reviewMinutes(1)).toBe(1);
    expect(reviewMinutes(14)).toBe(6);
  });
});

// Dates are built from local components: the week and its days are local
// calendar days, so these hold in any TZ the suite runs in.
describe('startOfWeek / buildWeek', () => {
  // Wednesday, 18 Nov 2026, 15:00 local
  const now = new Date(2026, 10, 18, 15);

  it('starts the week on Monday at local midnight', () => {
    expect(startOfWeek(now).getTime()).toBe(new Date(2026, 10, 16).getTime());
    // Sunday belongs to the week that started the Monday before.
    expect(startOfWeek(new Date(2026, 10, 22, 9)).getTime()).toBe(new Date(2026, 10, 16).getTime());
  });

  it('keeps late-evening local times on the local day', () => {
    expect(dateKey(new Date(2026, 11, 1, 23, 30))).toBe('2026-12-01');
    expect(dateKey(new Date(2026, 11, 1, 0, 5))).toBe('2026-12-01');
  });

  it('marks active, today and future days', () => {
    const week = buildWeek(now, ['2026-11-16', '2026-11-18', '2026-11-10']);
    expect(week.map((d) => d.label).join('')).toBe('MTWTFSS');
    expect(week.map((d) => d.date)[0]).toBe('2026-11-16');
    expect(week.map((d) => d.active)).toEqual([true, false, true, false, false, false, false]);
    expect(week[2].isToday).toBe(true);
    expect(week.map((d) => d.isFuture)).toEqual([false, false, false, true, true, true, true]);
  });
});

describe('countThisWeek', () => {
  it('counts items since local Monday midnight', () => {
    const now = new Date(2026, 10, 18, 15);
    const items = [
      { created_at: new Date(2026, 10, 18, 10).toISOString() },
      { created_at: new Date(2026, 10, 16, 0, 0, 0).toISOString() },
      { created_at: new Date(2026, 10, 15, 23, 59, 59).toISOString() },
    ];
    expect(countThisWeek(items, now)).toBe(2);
  });
});

describe('previewText', () => {
  it('flattens whitespace and cuts on a word boundary', () => {
    expect(previewText('a\n\nb  c')).toBe('a b c');
    expect(previewText('one two three four', 12)).toBe('one two…');
  });
});
