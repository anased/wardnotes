--
-- Undo content_types.sql (2026-12-02)
--
-- * Restores notes.content_type (with its check and index) from
--   backup.notes_pre_content_types and removes the labels the migration
--   added (only from notes that did not have them before).
-- * Drops flashcards.topic_id (cards lose their topic).
-- * Label rows added to the tags table are kept (harmless; delete them in
--   Settings > Labels if unwanted).
--
-- Ends with ROLLBACK by default (dry run); change to COMMIT to apply.
--

BEGIN;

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

DROP INDEX IF EXISTS public.flashcards_topic_id_idx;
ALTER TABLE public.flashcards DROP CONSTRAINT IF EXISTS flashcards_topic_fkey;
ALTER TABLE public.flashcards DROP COLUMN IF EXISTS topic_id;

ROLLBACK;  -- dry run. Change to COMMIT to apply.
