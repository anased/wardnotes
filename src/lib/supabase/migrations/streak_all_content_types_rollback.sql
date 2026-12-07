--
-- Undo streak_all_content_types.sql: only new notes move the streak again.
-- (daily_activity rows already written are kept.)
--

BEGIN;

DROP TRIGGER IF EXISTS on_article_created ON public.article_reads;
DROP TRIGGER IF EXISTS on_trial_created ON public.trials;
DROP TRIGGER IF EXISTS on_flashcard_created ON public.flashcards;

COMMIT;
