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
  id: string;
  card_type: string;
  front_content?: string | null;
  back_content?: string | null;
  cloze_content?: string | null;
  tags?: string[] | null;
}

/** The text a flashcard is listed by: its front, or its cloze text. */
export function flashcardTitle(card: Omit<FlashcardLike, 'id'>): string {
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

/** Item id -> the ids of the topics it is filed under. */
export type TopicsOf = Record<string, string[]>;

/** True when the item has every label and is filed under one of the topics. */
function matchesFields(item: { id: string; tags?: string[] | null }, f: ContentFilterInput, topicsOf: TopicsOf): boolean {
  return (
    f.tags.every((t) => hasTag(item.tags ?? [], t)) &&
    (!f.topicIds || (topicsOf[item.id] ?? []).some((id) => f.topicIds!.has(id)))
  );
}

/** Flashcards matching the search (front, back, cloze), labels (all of them) and topic. */
export function filterFlashcards<T extends FlashcardLike>(cards: T[], f: ContentFilterInput, topicsOf: TopicsOf): T[] {
  const words = searchWords(f.q);
  return cards.filter(
    (c) =>
      matchesFields(c, f, topicsOf) &&
      matchesWords(words, c.front_content, c.back_content, c.cloze_content && clozePlainText(c.cloze_content))
  );
}

interface ArticleLike {
  id: string;
  title: string;
  journal?: string | null;
  tags?: string[] | null;
}

/** Articles matching the search (title, journal), labels and topic. */
export function filterArticles<T extends ArticleLike>(articles: T[], f: ContentFilterInput, topicsOf: TopicsOf): T[] {
  const words = searchWords(f.q);
  return articles.filter((a) => matchesFields(a, f, topicsOf) && matchesWords(words, a.title, a.journal));
}

interface TrialLike {
  id: string;
  acronym: string;
  full_name?: string | null;
  tags?: string[] | null;
}

/** Trials matching the search (acronym, name), labels and topic. */
export function filterTrials<T extends TrialLike>(trials: T[], f: ContentFilterInput, topicsOf: TopicsOf): T[] {
  const words = searchWords(f.q);
  return trials.filter((t) => matchesFields(t, f, topicsOf) && matchesWords(words, t.acronym, t.full_name));
}
