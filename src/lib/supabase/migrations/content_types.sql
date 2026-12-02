--
-- Content types (2026-12-02)
--
-- WardNotes now has four content types: notes, articles (Reading), trials and
-- flashcards. Notes no longer have a "type" of their own:
--
--   * Each note's notes.content_type becomes a label (tag) on the note:
--       question -> "question", article -> "article", trial -> "trial",
--       review -> "review", case -> "case". "other" is dropped (no label).
--     The label is appended after the note's existing labels; a note that
--     already has the label (any spelling) keeps it as is.
--   * The labels get rows in the tags table so they show in label management
--     and filters.
--   * notes.content_type (its index and check) is dropped.
--
-- Flashcards can be filed under a topic:
--   * flashcards.topic_id (nullable). Deleting the topic clears it.
--
-- * Transactional; DRY RUN BY DEFAULT (ends with ROLLBACK, the final SELECT
--   reports the changes). Change ROLLBACK to COMMIT to apply.
-- * Idempotent: safe to run again once applied.
-- * Takes its own snapshot (backup.notes_pre_content_types) on the first real
--   run; undo with content_types_rollback.sql.
-- * Deploy the app version that no longer reads notes.content_type first.
--

BEGIN;

-- ---------------------------------------------------------------------------
-- Note types -> labels
-- ---------------------------------------------------------------------------

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'notes' AND column_name = 'content_type'
  ) THEN
    -- Snapshot (kept only when the script is committed)
    CREATE SCHEMA IF NOT EXISTS backup;
    REVOKE ALL ON SCHEMA backup FROM public, anon, authenticated;
    CREATE TABLE IF NOT EXISTS backup.notes_pre_content_types AS
      SELECT id, user_id, tags, content_type FROM public.notes;
    REVOKE ALL ON ALL TABLES IN SCHEMA backup FROM public, anon, authenticated;

    CREATE TEMP TABLE content_type_before ON COMMIT DROP AS
      SELECT id, user_id, title, tags, content_type
      FROM public.notes
      WHERE content_type IS NOT NULL AND content_type <> 'other';

    -- Label rows (one per user and label, unless one exists in any spelling)
    INSERT INTO public.tags (user_id, name)
    SELECT DISTINCT b.user_id, b.content_type
    FROM content_type_before b
    WHERE NOT EXISTS (
      SELECT 1 FROM public.tags tg
      WHERE tg.user_id = b.user_id AND lower(tg.name) = b.content_type
    );

    -- Append the label, in the user's existing spelling
    UPDATE public.notes n
    SET tags = COALESCE(n.tags, '{}'::text[]) || COALESCE(
          (SELECT tg.name FROM public.tags tg
           WHERE tg.user_id = n.user_id AND lower(tg.name) = n.content_type
           LIMIT 1),
          n.content_type)
    WHERE n.id IN (SELECT id FROM content_type_before)
      AND NOT EXISTS (SELECT 1 FROM unnest(COALESCE(n.tags, '{}'::text[])) t WHERE lower(t) = n.content_type);

    DROP INDEX IF EXISTS public.notes_user_content_type_idx;
    ALTER TABLE public.notes DROP CONSTRAINT IF EXISTS notes_content_type_check;
    ALTER TABLE public.notes DROP COLUMN content_type;
  ELSE
    CREATE TEMP TABLE content_type_before (id uuid, user_id uuid, title text, tags text[], content_type text)
      ON COMMIT DROP;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- Flashcards: optional topic
-- ---------------------------------------------------------------------------

ALTER TABLE public.flashcards ADD COLUMN IF NOT EXISTS topic_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'flashcards_topic_fkey'
  ) THEN
    -- The topic must be the card owner's; deleting it clears the card's topic.
    ALTER TABLE public.flashcards
      ADD CONSTRAINT flashcards_topic_fkey FOREIGN KEY (topic_id, user_id)
      REFERENCES public.topics (id, user_id) ON DELETE SET NULL (topic_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS flashcards_topic_id_idx ON public.flashcards (topic_id) WHERE topic_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- Report
-- ---------------------------------------------------------------------------

SELECT * FROM (
  SELECT 1 AS ord, 'summary' AS section, 'notes given a label' AS item, count(*)::text AS detail
  FROM content_type_before
  UNION ALL
  SELECT 2, 'label', b.content_type, count(*)::text
  FROM content_type_before b GROUP BY b.content_type
  UNION ALL
  SELECT 3, 'note', left(b.title, 60),
         array_to_string(b.tags, ', ') || '  =>  ' || array_to_string(n.tags, ', ')
  FROM content_type_before b JOIN public.notes n USING (id)
  UNION ALL
  SELECT 4, 'flashcards', 'topic_id column',
         CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
                           WHERE table_schema = 'public' AND table_name = 'flashcards' AND column_name = 'topic_id')
              THEN 'present' ELSE 'missing' END
) r
ORDER BY ord, section, item;

ROLLBACK;  -- dry run. Change to COMMIT to apply.
