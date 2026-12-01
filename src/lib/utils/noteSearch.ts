/**
 * Ranking for note search results.
 *
 * The database (search_notes, see migrations/smart_search.sql) decides which
 * notes match: every word of the query, in any order, with small typos
 * allowed. This file orders those matches by how well they match, so the
 * note you were thinking of comes first: an exact title beats a title that
 * contains every word, which beats a few words buried in the text. Ties keep
 * the newest note first.
 */

/** The parts of a note the ranking looks at; all but the title are optional. */
export interface SearchableNote {
  title: string;
  tags?: string[] | null;
  content?: unknown;
  created_at?: string;
}

/** Lowercase words of a query or text: letters and digits, no punctuation. */
export function searchTerms(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w !== '');
}

/** The query's distinct words. */
function queryTerms(query: string): string[] {
  return Array.from(new Set(searchTerms(query)));
}

/** pg_trgm-style trigrams of one word ("cat" -> "  c", " ca", "cat", "at "). */
function trigrams(word: string): Set<string> {
  const padded = `  ${word} `;
  const out = new Set<string>();
  for (let i = 0; i + 3 <= padded.length; i++) out.add(padded.slice(i, i + 3));
  return out;
}

/**
 * How much of `term` appears in its best-matching word of `words` (0..1):
 * the share of the term's trigrams that word has. Close to pg_trgm's
 * word_similarity, which the database uses to decide what matches.
 */
export function bestWordSimilarity(term: string, words: string[]): number {
  const t = trigrams(term);
  let best = 0;
  for (const w of words) {
    if (w === term) return 1;
    const wt = trigrams(w);
    let shared = 0;
    t.forEach((g) => {
      if (wt.has(g)) shared++;
    });
    best = Math.max(best, shared / t.size);
  }
  return best;
}

/** Similarity a word needs to count as a typo match (same as the database). */
export function fuzzyThreshold(term: string): number {
  if (term.length < 4) return Infinity; // short words must match exactly
  if (term.length <= 5) return 0.6;
  if (term.length === 6) return 0.5;
  return 0.4;
}

/** The visible text of a note's content (TipTap JSON, or a plain string). */
export function noteBodyText(content: unknown): string {
  if (typeof content === 'string') return content.replace(/<[^>]*>/g, ' ');
  const parts: string[] = [];
  const visit = (node: unknown) => {
    if (Array.isArray(node)) {
      node.forEach(visit);
    } else if (node && typeof node === 'object') {
      const obj = node as Record<string, unknown>;
      if (typeof obj.text === 'string') parts.push(obj.text);
      if (obj.content) visit(obj.content);
    }
  };
  visit(content);
  return parts.join(' ');
}

interface Field {
  text: string;
  words: string[];
}

function field(text: string): Field {
  const lower = text.toLowerCase();
  return { text: lower, words: searchTerms(lower) };
}

/** How well one query word matches a field: 1 whole word, 0.9 start of a word, 0.8 inside a word, less for a typo, 0 none. */
function termStrength(term: string, f: Field): number {
  if (f.words.includes(term)) return 1;
  if (f.words.some((w) => w.startsWith(term))) return 0.9;
  if (f.text.includes(term)) return 0.8;
  const sim = bestWordSimilarity(term, f.words);
  return sim >= fuzzyThreshold(term) ? 0.6 * sim : 0;
}

/** Relevance score of a note for a query; higher is a better match. */
export function scoreNote(note: SearchableNote, query: string): number {
  const phrase = query.trim().toLowerCase().replace(/\s+/g, ' ');
  const terms = queryTerms(query);
  if (!phrase) return 0;

  const title = field(note.title || '');
  const tags = (note.tags ?? []).map((t) => t.toLowerCase());
  const tagField = field(tags.join(' '));
  const body = note.content === undefined ? null : field(noteBodyText(note.content));

  let score = 0;

  // The whole query as typed
  const titleText = title.text.trim().replace(/\s+/g, ' ');
  if (titleText === phrase) score += 1000;
  else if (titleText.startsWith(phrase)) score += 600;
  else if (titleText.includes(phrase)) score += 400;
  if (tags.includes(phrase)) score += 300;
  if (body?.text.includes(phrase)) score += 60;

  // Each word, wherever it is
  let matched = 0;
  let inTitle = 0;
  for (const term of terms) {
    const t = termStrength(term, title);
    const g = termStrength(term, tagField);
    const b = body ? termStrength(term, body) : 0;
    score += 80 * t + 40 * g + 12 * b;
    if (t > 0) inTitle++;
    if (t > 0 || g > 0 || b > 0) matched++;
  }

  if (terms.length > 0) {
    // Notes with every word come before notes with only some of them
    score += 300 * (matched / terms.length);
    if (inTitle === terms.length) score += 200;
  }

  return score;
}

/**
 * Orders notes by relevance to the query (best first), newest first among
 * equals. Returns a new array; with an empty query the order is unchanged.
 */
export function rankNotes<T extends SearchableNote>(notes: T[], query: string): T[] {
  if (!query.trim()) return notes.slice();
  const scored = notes.map((note, index) => ({ note, index, score: scoreNote(note, query) }));
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const byDate = (b.note.created_at ?? '').localeCompare(a.note.created_at ?? '');
    return byDate !== 0 ? byDate : a.index - b.index;
  });
  return scored.map((s) => s.note);
}
