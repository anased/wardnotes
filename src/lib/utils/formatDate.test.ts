import { formatDisplayDate, isPast } from './formatDate';

describe('formatDisplayDate', () => {
  it('spells out the month so day and month cannot be swapped', () => {
    expect(formatDisplayDate('2027-01-11T12:00:00Z', 'en-US', 'UTC')).toBe('Jan 11, 2027');
    expect(formatDisplayDate('2027-01-11T12:00:00Z', 'en-GB', 'UTC')).toBe('11 Jan 2027');
  });

  it('returns an empty string for invalid input', () => {
    expect(formatDisplayDate('not a date')).toBe('');
  });
});

describe('isPast', () => {
  const now = new Date('2026-12-07T00:00:00Z');
  it('detects past and future dates', () => {
    expect(isPast('2026-01-11T00:00:00Z', now)).toBe(true);
    expect(isPast('2027-01-11T00:00:00Z', now)).toBe(false);
    expect(isPast(null, now)).toBe(false);
  });
});
