--
-- Count note activity in the user's local time zone
--
-- daily_activity.date was written by update_daily_activity() from the server's
-- CURRENT_DATE (UTC), so a note at 8pm in New York on Dec 1 was filed under
-- Dec 2, and the original time can't be recovered from that table. This
-- function buckets notes.created_at by the IANA zone the client passes
-- (Intl.DateTimeFormat().resolvedOptions().timeZone), so days, "today" and
-- streaks follow the user's own calendar, DST included.
--
-- Returns one row per local day in [p_start, p_end] with at least one note.
-- streak_days is the length of the run of consecutive active days ending on
-- that day, computed over the user's whole history up to p_end, so a streak
-- longer than the requested range is still reported in full.
--
-- History now comes from notes: deleting all of a day's notes removes that
-- day from the streak (daily_activity kept counting it).
--
-- Apply BEFORE deploying the app version that calls get_note_activity, or the
-- streak page and dashboard streak will fail to load.
--
-- SECURITY INVOKER + auth.uid(): a caller only ever sees their own notes,
-- with the notes RLS policies applying as well.
--
-- daily_activity and its trigger are left in place and unused by the app; a
-- later migration can drop them once this has shipped.
--

CREATE INDEX IF NOT EXISTS notes_user_created_at_idx ON public.notes (user_id, created_at);

CREATE OR REPLACE FUNCTION public.get_note_activity(p_tz text, p_start date, p_end date)
RETURNS TABLE (day date, notes_count integer, streak_days integer)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH days AS (
    SELECT (n.created_at AT TIME ZONE p_tz)::date AS day,
           count(*)::integer AS notes_count
    FROM public.notes n
    WHERE n.user_id = auth.uid()
      AND n.created_at < ((p_end + 1)::timestamp AT TIME ZONE p_tz)
    GROUP BY 1
  ),
  islands AS (
    -- Consecutive days share the same (day - row_number) value.
    SELECT day, notes_count,
           day - (row_number() OVER (ORDER BY day))::integer AS grp
    FROM days
  ),
  streaks AS (
    SELECT day, notes_count,
           (row_number() OVER (PARTITION BY grp ORDER BY day))::integer AS streak_days
    FROM islands
  )
  SELECT day, notes_count, streak_days
  FROM streaks
  WHERE day BETWEEN p_start AND p_end
  ORDER BY day;
$$;

REVOKE ALL ON FUNCTION public.get_note_activity(text, date, date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_note_activity(text, date, date) TO authenticated;
