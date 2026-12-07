--
-- Streak counts every content type (2026-12-07)
--
-- Until now only a new note moved the daily streak (trigger on_note_created on
-- public.notes). Adding an article (Reading), a trial or a flashcard now counts
-- too: the same update_daily_activity() runs after an insert into
-- article_reads, trials and flashcards.
--
-- daily_activity.notes_count keeps its name but now counts every item added
-- that day (a batch of generated flashcards counts once per card).
--
-- * update_daily_activity() is unchanged apart from a fixed search_path
--   (it is SECURITY DEFINER).
-- * Additive only. Safe to run more than once.
--   Undo with streak_all_content_types_rollback.sql.
-- * Past days are not backfilled.
--

BEGIN;

CREATE OR REPLACE FUNCTION public.update_daily_activity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  today DATE := CURRENT_DATE;
  yesterday DATE := CURRENT_DATE - INTERVAL '1 day';
  current_streak INTEGER;
  has_yesterday_activity BOOLEAN;
BEGIN
  -- Check if user has activity for yesterday
  SELECT EXISTS (
    SELECT 1 FROM daily_activity
    WHERE user_id = NEW.user_id AND date = yesterday
  ) INTO has_yesterday_activity;

  -- Get current streak
  SELECT COALESCE(MAX(streak_days), 0) INTO current_streak
  FROM daily_activity
  WHERE user_id = NEW.user_id AND date = yesterday;

  -- If yesterday has activity, increment streak, otherwise reset to 1
  IF has_yesterday_activity THEN
    current_streak := current_streak + 1;
  ELSE
    current_streak := 1;
  END IF;

  -- Insert or update today's activity
  INSERT INTO daily_activity (user_id, date, notes_count, streak_days)
  VALUES (NEW.user_id, today, 1, current_streak)
  ON CONFLICT (user_id, date)
  DO UPDATE SET
    notes_count = daily_activity.notes_count + 1,
    streak_days = current_streak,
    updated_at = NOW();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_article_created ON public.article_reads;
CREATE TRIGGER on_article_created AFTER INSERT ON public.article_reads
  FOR EACH ROW EXECUTE FUNCTION public.update_daily_activity();

DROP TRIGGER IF EXISTS on_trial_created ON public.trials;
CREATE TRIGGER on_trial_created AFTER INSERT ON public.trials
  FOR EACH ROW EXECUTE FUNCTION public.update_daily_activity();

DROP TRIGGER IF EXISTS on_flashcard_created ON public.flashcards;
CREATE TRIGGER on_flashcard_created AFTER INSERT ON public.flashcards
  FOR EACH ROW EXECUTE FUNCTION public.update_daily_activity();

COMMIT;
