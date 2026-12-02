--
-- Rollback for add_annotation_color.sql (picked colours are lost).
--

BEGIN;

ALTER TABLE public.article_annotations
  DROP CONSTRAINT IF EXISTS article_annotations_color_check,
  DROP COLUMN IF EXISTS color;

COMMIT;
