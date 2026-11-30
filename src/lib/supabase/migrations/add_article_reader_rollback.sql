--
-- Rollback for add_article_reader.sql
--
-- Drops annotations and the reader columns, and restores article_reads.sections and
-- an empty article_guides table (the guides themselves are not recovered). Fails if
-- article_highlights rows exist in api_usage_logs; delete those first if needed.
--

BEGIN;

DROP TABLE IF EXISTS public.article_annotations;

ALTER TABLE public.article_reads
  DROP COLUMN IF EXISTS pages,
  DROP COLUMN IF EXISTS reader_note,
  DROP COLUMN IF EXISTS highlights_at,
  DROP COLUMN IF EXISTS highlights_model,
  ADD COLUMN IF NOT EXISTS sections jsonb;

CREATE TABLE IF NOT EXISTS public.article_guides (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  article_read_id  uuid NOT NULL,
  user_id          uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  budget_minutes   integer NOT NULL,
  sections         jsonb NOT NULL DEFAULT '[]',
  facts            jsonb NOT NULL DEFAULT '[]',
  guide            jsonb NOT NULL DEFAULT '{}',
  model            text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT article_guides_budget_check CHECK (budget_minutes IN (10, 20, 45)),
  CONSTRAINT article_guides_read_fkey FOREIGN KEY (article_read_id, user_id)
    REFERENCES public.article_reads (id, user_id) ON DELETE CASCADE
);
ALTER TABLE public.article_guides ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.api_usage_logs DROP CONSTRAINT IF EXISTS valid_feature_type;
ALTER TABLE public.api_usage_logs ADD CONSTRAINT valid_feature_type CHECK (
  feature_type IN ('flashcard_generation', 'note_improvement', 'answer_questions', 'trial_extraction',
                   'article_primer', 'article_guide')
);

COMMIT;
