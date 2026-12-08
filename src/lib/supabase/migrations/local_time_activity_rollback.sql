-- Rollback for local_time_activity.sql
-- Redeploy the previous app version (which reads daily_activity) before running this.
DROP FUNCTION IF EXISTS public.get_note_activity(text, date, date);
DROP INDEX IF EXISTS public.notes_user_created_at_idx;
