// src/lib/stripe/periodEnd.ts

/**
 * The shape we read period-end data from. Stripe moved `current_period_end`
 * off the Subscription and onto each SubscriptionItem in API version
 * 2025-03-31.basil (we pin 2025-04-30.basil), so a top-level read is
 * `undefined` on current payloads. Older payloads (and some test fixtures)
 * still carry it at the top level, so both are accepted.
 */
export interface SubscriptionPeriodSource {
  current_period_end?: number | null;
  current_period?: { end?: number | null } | null;
  items?: { data?: Array<{ current_period_end?: number | null }> | null } | null;
}

/**
 * End of the subscription's current billing period, or null when the payload
 * doesn't say. Callers must not invent a date when this is null: leave the
 * stored value alone instead.
 */
export function getSubscriptionPeriodEnd(subscription: SubscriptionPeriodSource): Date | null {
  const candidates: number[] = [];

  for (const item of subscription.items?.data ?? []) {
    if (typeof item?.current_period_end === 'number') candidates.push(item.current_period_end);
  }
  if (typeof subscription.current_period_end === 'number') {
    candidates.push(subscription.current_period_end);
  }
  if (typeof subscription.current_period?.end === 'number') {
    candidates.push(subscription.current_period.end);
  }

  if (candidates.length === 0) return null;
  // With several items the subscription renews when the last of them does.
  return new Date(Math.max(...candidates) * 1000);
}
