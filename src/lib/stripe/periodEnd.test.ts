import { getSubscriptionPeriodEnd } from './periodEnd';

const jan11_2027 = Date.UTC(2027, 0, 11) / 1000;

describe('getSubscriptionPeriodEnd', () => {
  it('reads the period end from subscription items (basil API)', () => {
    expect(
      getSubscriptionPeriodEnd({ items: { data: [{ current_period_end: jan11_2027 }] } })?.toISOString()
    ).toBe('2027-01-11T00:00:00.000Z');
  });

  it('falls back to the legacy top-level field', () => {
    expect(getSubscriptionPeriodEnd({ current_period_end: jan11_2027 })?.getTime()).toBe(jan11_2027 * 1000);
  });

  it('uses the latest item period end when there are several', () => {
    const later = jan11_2027 + 86400;
    expect(
      getSubscriptionPeriodEnd({
        items: { data: [{ current_period_end: jan11_2027 }, { current_period_end: later }] },
      })?.getTime()
    ).toBe(later * 1000);
  });

  it('returns null rather than guessing when no period end is present', () => {
    expect(getSubscriptionPeriodEnd({ items: { data: [{}] } })).toBeNull();
    expect(getSubscriptionPeriodEnd({})).toBeNull();
  });
});
