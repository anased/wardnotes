--
-- Content types (2026-12-02)
--
-- WardNotes has four content types: notes, articles (Reading), trials and
-- flashcards. All of them can be filed under several topics and carry labels;
-- notes, articles and trials can be linked to each other (flashcards are tied
-- to the note they were made from).
--
-- Notes no longer have a "type":
--   * Each note's notes.content_type becomes a label (tag) on the note:
--       question -> "question", article -> "article", trial -> "trial",
--       review -> "review", case -> "case". "other" is dropped (no label).
--     The label is appended after the note's existing labels, in the user's
--     existing spelling; a note that already has it (any spelling) keeps it.
--   * The labels get rows in the tags table (label management and filters).
--   * notes.content_type (its index and check) is dropped.
--
-- Labels:
--   * trials.tags and article_reads.tags (text[], default empty).
--
-- Topics (several per item):
--   * article_topics  article <-> topic. Backfilled from the topics of each
--                     article's summary note, so articles stay where they
--                     showed before.
--   * flashcard_topics flashcard <-> topic. (A flashcards.topic_id column left
--                     by an earlier draft of this script is copied over and
--                     dropped.)
--
-- Links:
--   * note_links accepts 'article' as a source or target; deleting an article
--     removes its links.
--
-- * Transactional; DRY RUN BY DEFAULT (ends with ROLLBACK, the final SELECT
--   reports the changes). Change ROLLBACK to COMMIT to apply.
-- * Idempotent: safe to run again once applied.
-- * Requires add_topics.sql and add_article_reads.sql.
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
-- Labels on trials and articles
-- ---------------------------------------------------------------------------

ALTER TABLE public.trials ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.article_reads ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}';

-- ---------------------------------------------------------------------------
-- Topics for articles and flashcards
-- ---------------------------------------------------------------------------

-- Lets flashcard_topics reference (flashcard id, owner) pairs.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'flashcards_id_user_id_key') THEN
    ALTER TABLE public.flashcards ADD CONSTRAINT flashcards_id_user_id_key UNIQUE (id, user_id);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.article_topics (
  article_read_id uuid NOT NULL,
  topic_id        uuid NOT NULL,
  user_id         uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (article_read_id, topic_id),
  CONSTRAINT article_topics_article_fkey FOREIGN KEY (article_read_id, user_id)
    REFERENCES public.article_reads (id, user_id) ON DELETE CASCADE,
  CONSTRAINT article_topics_topic_fkey FOREIGN KEY (topic_id, user_id)
    REFERENCES public.topics (id, user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS article_topics_topic_idx ON public.article_topics (topic_id);
CREATE INDEX IF NOT EXISTS article_topics_user_id_idx ON public.article_topics (user_id);

CREATE TABLE IF NOT EXISTS public.flashcard_topics (
  flashcard_id uuid NOT NULL,
  topic_id     uuid NOT NULL,
  user_id      uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (flashcard_id, topic_id),
  CONSTRAINT flashcard_topics_flashcard_fkey FOREIGN KEY (flashcard_id, user_id)
    REFERENCES public.flashcards (id, user_id) ON DELETE CASCADE,
  CONSTRAINT flashcard_topics_topic_fkey FOREIGN KEY (topic_id, user_id)
    REFERENCES public.topics (id, user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS flashcard_topics_topic_idx ON public.flashcard_topics (topic_id);
CREATE INDEX IF NOT EXISTS flashcard_topics_user_id_idx ON public.flashcard_topics (user_id);

-- Articles start under the topics of their summary note
INSERT INTO public.article_topics (article_read_id, topic_id, user_id)
SELECT a.id, nt.topic_id, a.user_id
FROM public.article_reads a
JOIN public.note_topics nt ON nt.note_id = a.note_id AND nt.user_id = a.user_id
ON CONFLICT DO NOTHING;

-- flashcards.topic_id from an earlier draft of this script
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'flashcards' AND column_name = 'topic_id'
  ) THEN
    INSERT INTO public.flashcard_topics (flashcard_id, topic_id, user_id)
    SELECT id, topic_id, user_id FROM public.flashcards WHERE topic_id IS NOT NULL
    ON CONFLICT DO NOTHING;
    DROP INDEX IF EXISTS public.flashcards_topic_id_idx;
    ALTER TABLE public.flashcards DROP CONSTRAINT IF EXISTS flashcards_topic_fkey;
    ALTER TABLE public.flashcards DROP COLUMN topic_id;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- Links: articles as a source or target
-- ---------------------------------------------------------------------------

ALTER TABLE public.note_links DROP CONSTRAINT IF EXISTS note_links_source_type_check;
ALTER TABLE public.note_links ADD CONSTRAINT note_links_source_type_check
  CHECK (source_type IN ('note', 'trial', 'article'));
ALTER TABLE public.note_links DROP CONSTRAINT IF EXISTS note_links_target_type_check;
ALTER TABLE public.note_links ADD CONSTRAINT note_links_target_type_check
  CHECK (target_type IN ('note', 'trial', 'article'));

-- Both ends must exist and belong to the link's owner.
CREATE OR REPLACE FUNCTION public.note_links_check_endpoints()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NOT (
    CASE NEW.source_type
      WHEN 'note'    THEN EXISTS (SELECT 1 FROM public.notes  WHERE id = NEW.source_id AND user_id = NEW.user_id)
      WHEN 'trial'   THEN EXISTS (SELECT 1 FROM public.trials WHERE id = NEW.source_id AND user_id = NEW.user_id)
      WHEN 'article' THEN EXISTS (SELECT 1 FROM public.article_reads WHERE id = NEW.source_id AND user_id = NEW.user_id)
      ELSE false
    END
  ) THEN
    RAISE EXCEPTION 'Link source % % not found', NEW.source_type, NEW.source_id
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF NOT (
    CASE NEW.target_type
      WHEN 'note'    THEN EXISTS (SELECT 1 FROM public.notes  WHERE id = NEW.target_id AND user_id = NEW.user_id)
      WHEN 'trial'   THEN EXISTS (SELECT 1 FROM public.trials WHERE id = NEW.target_id AND user_id = NEW.user_id)
      WHEN 'article' THEN EXISTS (SELECT 1 FROM public.article_reads WHERE id = NEW.target_id AND user_id = NEW.user_id)
      ELSE false
    END
  ) THEN
    RAISE EXCEPTION 'Link target % % not found', NEW.target_type, NEW.target_id
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS article_reads_cleanup_links ON public.article_reads;
CREATE TRIGGER article_reads_cleanup_links AFTER DELETE ON public.article_reads
  FOR EACH ROW EXECUTE FUNCTION public.note_links_cleanup('article');

-- ---------------------------------------------------------------------------
-- Row Level Security: own rows only
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['article_topics', 'flashcard_topics']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);

    EXECUTE format('DROP POLICY IF EXISTS "Users can view their own %1$s" ON public.%1$I', t);
    EXECUTE format('DROP POLICY IF EXISTS "Users can create their own %1$s" ON public.%1$I', t);
    EXECUTE format('DROP POLICY IF EXISTS "Users can update their own %1$s" ON public.%1$I', t);
    EXECUTE format('DROP POLICY IF EXISTS "Users can delete their own %1$s" ON public.%1$I', t);

    EXECUTE format('CREATE POLICY "Users can view their own %1$s" ON public.%1$I
                      FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id)', t);
    EXECUTE format('CREATE POLICY "Users can create their own %1$s" ON public.%1$I
                      FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id)', t);
    EXECUTE format('CREATE POLICY "Users can update their own %1$s" ON public.%1$I
                      FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id)
                      WITH CHECK ((SELECT auth.uid()) = user_id)', t);
    EXECUTE format('CREATE POLICY "Users can delete their own %1$s" ON public.%1$I
                      FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id)', t);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- Report
-- ---------------------------------------------------------------------------

SELECT * FROM (
  SELECT 1 AS ord, 'summary' AS section, 'notes given a label' AS item, count(*)::text AS detail
  FROM content_type_before
  UNION ALL
  SELECT 1, 'summary', 'article topic links', count(*)::text FROM public.article_topics
  UNION ALL
  SELECT 1, 'summary', 'flashcard topic links', count(*)::text FROM public.flashcard_topics
  UNION ALL
  SELECT 2, 'label', b.content_type, count(*)::text
  FROM content_type_before b GROUP BY b.content_type
  UNION ALL
  SELECT 3, 'note', left(b.title, 60),
         array_to_string(b.tags, ', ') || '  =>  ' || array_to_string(n.tags, ', ')
  FROM content_type_before b JOIN public.notes n USING (id)
) r
ORDER BY ord, section, item;

ROLLBACK;  -- dry run. Change to COMMIT to apply.
