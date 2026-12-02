--
-- Highlight colours (2026-12-02): users pick a colour for their own highlights in the
-- PDF reader. NULL means "use the kind's colour" (AI highlights are always NULL).
--
-- Requires add_article_reader.sql. Safe to run more than once.
-- Undo with add_annotation_color_rollback.sql.
--

BEGIN;

ALTER TABLE public.article_annotations
  ADD COLUMN IF NOT EXISTS color text;

ALTER TABLE public.article_annotations DROP CONSTRAINT IF EXISTS article_annotations_color_check;
ALTER TABLE public.article_annotations ADD CONSTRAINT article_annotations_color_check
  CHECK (color IS NULL OR color IN ('yellow', 'green', 'blue', 'pink', 'purple'));

COMMIT;
