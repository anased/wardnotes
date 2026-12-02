import { hasTag } from './tagUtils';

/**
 * Library filtering for the content types that aren't notes. Notes are
 * filtered in the database (filterNotes); articles, trials and flashcards are
 * few enough to filter here.
 */

/** The words of a search, lower-cased (blank: no search). */
export function searchWords(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean);
}

/** True when every search word appears somewhere in the given texts. */
export function matchesWords(words: string[], ...texts: (string | null | undefined)[]): boolean {
  if (words.length === 0) return true;
  const haystack = texts.filter(Boolean).join(' ').toLowerCase();
  return words.every((w) => haystack.includes(w));
}

/** Cloze text as it reads with the answers shown: "{{c1::aspirin::drug}}" -> "aspirin". */
export function clozePlainText(cloze: string): string {
  return cloze.replace(/\{\{c\d+::(.*?)(?:::.*?)?\}\}/g, '$1');
}

interface FlashcardLike {
  card_type: string;
  front_content?: string | null;
  back_content?: string | null;
  cloze_content?: string | null;
  tags?: string[] | null;
  topic_id?: string | null;
}

/** The text a flashcard is listed by: its front, or its cloze text. */
export function flashcardTitle(card: FlashcardLike): string {
  if (card.card_type === 'cloze') return clozePlainText(card.cloze_content || '').trim();
  return (card.front_content || '').trim();
}

export interface ContentFilterInput {
  /** Text search. */
  q: string;
  /** Labels the item must all have. */
  tags: string[];
  /** Topic ids an item must be filed under (the topic and its subtopics); null: any topic. */
  topicIds: Set<string> | null;
}

/** Flashcards matching the search, labels (all of them) and topic. */
export function filterFlashcards<T extends FlashcardLike>(cards: T[], f: ContentFilterInput): T[] {
  const words = searchWords(f.q);
  return cards.filter(
    (c) =>
      f.tags.every((t) => hasTag(c.tags ?? [], t)) &&
      (!f.topicIds || (!!c.topic_id && f.topicIds.has(c.topic_id))) &&
      matchesWords(words, c.front_content, c.back_content, c.cloze_content && clozePlainText(c.cloze_content))
  );
}

interface ArticleLike {
  title: string;
  journal?: string | null;
  note_id?: string | null;
}

/**
 * Articles matching the search and topic. An article is filed under the
 * topics of its summary note, so `noteIdsInTopic` holds the ids of the notes
 * in the topic (null: any topic).
 */
export function filterArticles<T extends ArticleLike>(articles: T[], q: string, noteIdsInTopic: Set<string> | null): T[] {
  const words = searchWords(q);
  return articles.filter(
    (a) =>
      (!noteIdsInTopic || (!!a.note_id && noteIdsInTopic.has(a.note_id))) && matchesWords(words, a.title, a.journal)
  );
}

interface TrialLike {
  id: string;
  acronym: string;
  full_name?: string | null;
}

/** Trials matching the search and topic (`topicsOf`: trial id -> topic ids). */
export function filterTrials<T extends TrialLike>(
  trials: T[],
  q: string,
  topicIds: Set<string> | null,
  topicsOf: Record<string, string[]>
): T[] {
  const words = searchWords(q);
  return trials.filter(
    (t) =>
      (!topicIds || (topicsOf[t.id] ?? []).some((id) => topicIds.has(id))) &&
      matchesWords(words, t.acronym, t.full_name)
  );
}
