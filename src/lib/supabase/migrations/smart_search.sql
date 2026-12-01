--
-- Smarter note search (2026-12-01)
--
-- search_notes used to match the whole query as one exact substring of the
-- title, the raw content JSON or a tag. "heart failure management" missed a
-- note titled "Management of heart failure", a typo found nothing, and words
-- like "paragraph" or "bold" matched every note (they are JSON keys).
--
-- Now:
--   * The query is split into words; a note matches when every word appears
--     somewhere in it, in any order: title, tags, topic names or the note's
--     text (only the text, not the JSON around it).
--   * Words of 4+ letters also match with small typos and spelling variants
--     ("diabtes", "hemorrhage" ~ "haemorrhage"), via pg_trgm strict word
--     similarity.
--   * If no note has every word, notes with at least half of the words are
--     returned instead, so one extra or wrong word doesn't empty the results.
--   * Still only the caller's notes; same signature and return type, so the
--     web and mobile apps need no change to keep working. The web app ranks
--     the results by relevance (src/lib/utils/noteSearch.ts).
--
-- Rollback: smart_search_rollback.sql
--

BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;

-- The visible text of a note's content: the "text" values of the TipTap JSON,
-- or the content itself (tags stripped) when it is stored as a plain string.
CREATE OR REPLACE FUNCTION public.note_plain_text(p_content jsonb)
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE jsonb_typeof(p_content)
    WHEN 'string' THEN regexp_replace(p_content #>> '{}', '<[^>]*>', ' ', 'g')
    ELSE COALESCE((
      SELECT string_agg(v #>> '{}', ' ')
      FROM jsonb_path_query(p_content, 'strict $.**.text', '{}', true) AS v
      WHERE jsonb_typeof(v) = 'string'
    ), '')
  END
$$;

-- True when one search word occurs in the text: as a substring, or (words of
-- 4+ characters) as a close fuzzy match of a word in it. Both are lowercase.
-- Keep the thresholds in step with src/lib/utils/noteSearch.ts.
CREATE OR REPLACE FUNCTION public.search_term_matches(p_term text, p_text text)
RETURNS boolean
LANGUAGE sql IMMUTABLE
SET search_path = public, extensions
AS $$
  SELECT CASE
    WHEN strpos(p_text, p_term) > 0 THEN true
    WHEN char_length(p_term) < 4 THEN false
    -- strict_word_similarity compares against whole words; plain
    -- word_similarity also matched pieces spanning words and, on real notes,
    -- made "infection" match half the library.
    ELSE extensions.strict_word_similarity(p_term, p_text) >=
      CASE WHEN char_length(p_term) <= 5 THEN 0.6 ELSE 0.5 END
  END
$$;

CREATE OR REPLACE FUNCTION public.search_notes(search_query text)
RETURNS SETOF public.notes
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, extensions
AS $$
  WITH q AS (
    SELECT lower(btrim(search_query)) AS phrase,
           array(
             SELECT DISTINCT w
             FROM regexp_split_to_table(lower(search_query), '[^[:alnum:]]+') AS w
             WHERE w <> ''
           ) AS terms
  ),
  docs AS (
    SELECT n.id,
           lower(concat_ws(' ',
             n.title,
             array_to_string(n.tags, ' '),
             (SELECT string_agg(tp.name, ' ')
                FROM note_topics nt JOIN topics tp ON tp.id = nt.topic_id
               WHERE nt.note_id = n.id),
             public.note_plain_text(n.content)
           )) AS hay
    FROM notes n
    WHERE n.user_id = auth.uid()
  ),
  scored AS (
    SELECT d.id,
           (SELECT count(*) FROM unnest(q.terms) AS t WHERE public.search_term_matches(t, d.hay)) AS hits,
           cardinality(q.terms) AS n_terms,
           q.phrase <> '' AND strpos(d.hay, q.phrase) > 0 AS phrase_hit
    FROM docs d CROSS JOIN q
  ),
  matched AS (
    SELECT s.id
    FROM scored s
    WHERE s.phrase_hit
       OR (s.n_terms > 0 AND s.hits = s.n_terms)
       -- No note has every word: accept notes with at least half of them
       OR (s.n_terms >= 2
           AND s.hits >= ceil(s.n_terms / 2.0)
           AND NOT EXISTS (SELECT 1 FROM scored f WHERE f.n_terms > 0 AND f.hits = f.n_terms))
  )
  SELECT n.*
  FROM notes n
  JOIN matched m ON m.id = n.id
  ORDER BY n.created_at DESC
$$;

GRANT EXECUTE ON FUNCTION public.search_notes(text) TO authenticated;

COMMIT;
