--
-- Undo content_types.sql (2026-12-02)
--
-- * Restores notes.content_type (with its check and index) from
--   backup.notes_pre_content_types and removes the labels the migration
--   added (only from notes that did not have them before).
-- * Drops article_topics and flashcard_topics (articles and flashcards lose
--   their topics), and the labels on trials and articles.
-- * Removes links to and from articles and limits links to notes and trials
--   again.
-- * Label rows added to the tags table are kept (harmless; delete them in
--   Settings > Labels if unwanted).
--
-- Ends with ROLLBACK by default (dry run); change to COMMIT to apply.
--

BEGIN;

-- Note types
ALTER TABLE public.notes
  ADD COLUMN IF NOT EXISTS content_type text;

ALTER TABLE public.notes DROP CONSTRAINT IF EXISTS notes_content_type_check;
ALTER TABLE public.notes ADD CONSTRAINT notes_content_type_check
  CHECK (content_type IN ('question', 'article', 'trial', 'review', 'case', 'other'));

CREATE INDEX IF NOT EXISTS notes_user_content_type_idx ON public.notes (user_id, content_type);

UPDATE public.notes n
SET content_type = b.content_type
FROM backup.notes_pre_content_types b
WHERE b.id = n.id AND b.content_type IS NOT NULL;

-- Remove the label from notes that did not carry it before the migration
UPDATE public.notes n
SET tags = array(
  SELECT t FROM unnest(n.tags) WITH ORDINALITY AS u(t, ord)
  WHERE lower(t) <> b.content_type
  ORDER BY ord)
FROM backup.notes_pre_content_types b
WHERE b.id = n.id
  AND b.content_type IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM unnest(COALESCE(b.tags, '{}'::text[])) t WHERE lower(t) = b.content_type)
  AND EXISTS (SELECT 1 FROM unnest(n.tags) t WHERE lower(t) = b.content_type);

-- Topics and labels
DROP TABLE IF EXISTS public.article_topics;
DROP TABLE IF EXISTS public.flashcard_topics;
ALTER TABLE public.flashcards DROP CONSTRAINT IF EXISTS flashcards_id_user_id_key;
ALTER TABLE public.trials DROP COLUMN IF EXISTS tags;
ALTER TABLE public.article_reads DROP COLUMN IF EXISTS tags;

-- Links
DROP TRIGGER IF EXISTS article_reads_cleanup_links ON public.article_reads;
DELETE FROM public.note_links WHERE source_type = 'article' OR target_type = 'article';
ALTER TABLE public.note_links DROP CONSTRAINT IF EXISTS note_links_source_type_check;
ALTER TABLE public.note_links ADD CONSTRAINT note_links_source_type_check CHECK (source_type IN ('note', 'trial'));
ALTER TABLE public.note_links DROP CONSTRAINT IF EXISTS note_links_target_type_check;
ALTER TABLE public.note_links ADD CONSTRAINT note_links_target_type_check CHECK (target_type IN ('note', 'trial'));

CREATE OR REPLACE FUNCTION public.note_links_check_endpoints()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NOT (
    CASE NEW.source_type
      WHEN 'note'  THEN EXISTS (SELECT 1 FROM public.notes  WHERE id = NEW.source_id AND user_id = NEW.user_id)
      WHEN 'trial' THEN EXISTS (SELECT 1 FROM public.trials WHERE id = NEW.source_id AND user_id = NEW.user_id)
      ELSE false
    END
  ) THEN
    RAISE EXCEPTION 'Link source % % not found', NEW.source_type, NEW.source_id
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF NOT (
    CASE NEW.target_type
      WHEN 'note'  THEN EXISTS (SELECT 1 FROM public.notes  WHERE id = NEW.target_id AND user_id = NEW.user_id)
      WHEN 'trial' THEN EXISTS (SELECT 1 FROM public.trials WHERE id = NEW.target_id AND user_id = NEW.user_id)
      ELSE false
    END
  ) THEN
    RAISE EXCEPTION 'Link target % % not found', NEW.target_type, NEW.target_id
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  RETURN NEW;
END;
$$;

ROLLBACK;  -- dry run. Change to COMMIT to apply.
