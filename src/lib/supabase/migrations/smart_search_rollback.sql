--
-- Rollback for smart_search.sql: restores the previous search_notes (whole
-- query as one substring of title or content, or a tag ignoring case).
-- pg_trgm is left installed (other code may use it).
--

BEGIN;

CREATE OR REPLACE FUNCTION public.search_notes(search_query text)
RETURNS SETOF public.notes
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT *
  FROM notes
  WHERE
    user_id = auth.uid() AND
    (
      title ILIKE '%' || search_query || '%' OR
      content::TEXT ILIKE '%' || search_query || '%' OR
      EXISTS (SELECT 1 FROM unnest(tags) t WHERE lower(t) = lower(btrim(search_query)))
    )
  ORDER BY created_at DESC;
END;
$$;

DROP FUNCTION IF EXISTS public.search_term_matches(text, text);
DROP FUNCTION IF EXISTS public.note_plain_text(jsonb);

COMMIT;
