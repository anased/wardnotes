--
-- Deep Read reader (2026-11-30): replaces the reading guide with a PDF reader in
-- which the AI highlights and annotates, and users add their own highlights, notes
-- and questions. See docs/deep-read-plan.md.
--
--   article_guides                  dropped (the guide is gone)
--   article_reads.sections          dropped; replaced by
--   article_reads.pages             text of each PDF page (per user, private)
--   article_reads.reader_note       the AI's end-of-article note
--   article_reads.highlights_at/_model  when the AI highlights were made, and by what
--   article_annotations             AI highlights and user highlights, notes, questions
--
-- Requires add_article_reads.sql and add_article_full_text.sql. Safe to run more
-- than once. Undo with add_article_reader_rollback.sql (guides are not restored).
--

BEGIN;

DROP TABLE IF EXISTS public.article_guides;

ALTER TABLE public.article_reads
  DROP COLUMN IF EXISTS sections,
  ADD COLUMN IF NOT EXISTS pages jsonb,
  ADD COLUMN IF NOT EXISTS reader_note jsonb,
  ADD COLUMN IF NOT EXISTS highlights_at timestamptz,
  ADD COLUMN IF NOT EXISTS highlights_model text;

CREATE TABLE IF NOT EXISTS public.article_annotations (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  article_read_id  uuid NOT NULL,
  user_id          uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  source           text NOT NULL DEFAULT 'user',
  kind             text NOT NULL DEFAULT 'highlight',
  importance       text,
  page             integer NOT NULL,
  quote            text NOT NULL,
  rects            jsonb NOT NULL DEFAULT '[]',
  note             text,
  question         text,
  answer           text,
  flashcard_id     uuid REFERENCES public.flashcards(id) ON DELETE SET NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT article_annotations_source_check CHECK (source IN ('ai', 'user')),
  CONSTRAINT article_annotations_kind_check CHECK (kind IN (
    'core_idea', 'key_result', 'practice_point', 'caveat', 'definition', 'method',
    'highlight', 'note', 'question')),
  CONSTRAINT article_annotations_importance_check CHECK (importance IS NULL OR importance IN ('must', 'useful')),
  CONSTRAINT article_annotations_page_check CHECK (page >= 1),
  CONSTRAINT article_annotations_quote_check CHECK (btrim(quote) <> '' AND char_length(quote) <= 4000),
  CONSTRAINT article_annotations_read_fkey FOREIGN KEY (article_read_id, user_id)
    REFERENCES public.article_reads (id, user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS article_annotations_read_idx ON public.article_annotations (article_read_id, page);

DROP TRIGGER IF EXISTS article_annotations_set_updated_at ON public.article_annotations;
CREATE TRIGGER article_annotations_set_updated_at BEFORE UPDATE ON public.article_annotations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.article_annotations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.article_annotations FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.article_annotations TO authenticated;
DROP POLICY IF EXISTS "Users can view their own article_annotations" ON public.article_annotations;
DROP POLICY IF EXISTS "Users can create their own article_annotations" ON public.article_annotations;
DROP POLICY IF EXISTS "Users can update their own article_annotations" ON public.article_annotations;
DROP POLICY IF EXISTS "Users can delete their own article_annotations" ON public.article_annotations;
CREATE POLICY "Users can view their own article_annotations" ON public.article_annotations
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users can create their own article_annotations" ON public.article_annotations
  FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users can update their own article_annotations" ON public.article_annotations
  FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users can delete their own article_annotations" ON public.article_annotations
  FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);

-- Usage label for the highlights call (older labels stay valid for existing rows).
ALTER TABLE public.api_usage_logs DROP CONSTRAINT IF EXISTS valid_feature_type;
ALTER TABLE public.api_usage_logs ADD CONSTRAINT valid_feature_type CHECK (
  feature_type IN ('flashcard_generation', 'note_improvement', 'answer_questions', 'trial_extraction',
                   'article_primer', 'article_guide', 'article_highlights')
);

COMMIT;
