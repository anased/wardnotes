// src/lib/hooks/useDailyActivity.ts
import { useState, useEffect, useCallback, useMemo } from 'react';
import { getRecentActivity, DailyActivity } from '../supabase/client';
import { summarizeActivity } from '../utils/activity';

/**
 * Streak-page data from a single daily_activity query. The streak, today's
 * count, the 7-day chart and the month calendar are all derived from the same
 * rows so they can't contradict each other.
 */
export function useDailyActivity() {
  const [activity, setActivity] = useState<DailyActivity[]>([]);
  const [fetchedAt, setFetchedAt] = useState(() => new Date());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const fetchActivity = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const now = new Date();
      setActivity(await getRecentActivity(now));
      setFetchedAt(now);
    } catch (err) {
      setError(err as Error);
      console.error('Error fetching activity data:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchActivity();
  }, [fetchActivity]);

  const summary = useMemo(() => summarizeActivity(activity, fetchedAt), [activity, fetchedAt]);

  return {
    ...summary,
    /** Raw rows (month so far + last 7 days), for the calendar. */
    activity,
    /** The moment `activity` was fetched; use it as "now" when rendering it. */
    now: fetchedAt,
    loading,
    error,
    refreshActivity: fetchActivity,
  };
}
