/**
 * Content types: the kinds of things WardNotes keeps. Each has its own page;
 * topics, the Library filter and the New content menu list them together.
 */

export const CONTENT_TYPES = ['note', 'article', 'trial', 'flashcard'] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];

export const CONTENT_TYPE_LABELS: Record<ContentType, string> = {
  note: 'Note',
  article: 'Article',
  trial: 'Trial',
  flashcard: 'Flashcard',
};

export const CONTENT_TYPE_PLURALS: Record<ContentType, string> = {
  note: 'Notes',
  article: 'Articles',
  trial: 'Trials',
  flashcard: 'Flashcards',
};

export function isContentType(value: unknown): value is ContentType {
  return typeof value === 'string' && (CONTENT_TYPES as readonly string[]).includes(value);
}

/**
 * Where to create a new item of this type. With a topic, notes, trials and
 * flashcards start filed under it (articles get their topic when their
 * summary note is saved).
 */
export function newContentHref(type: ContentType, topicId?: string | null): string {
  const topic = topicId ? `topic=${encodeURIComponent(topicId)}` : '';
  switch (type) {
    case 'note':
      return topic ? `/notes/new?${topic}` : '/notes/new';
    case 'article':
      return '/reading?add=1';
    case 'trial':
      return `/trials?new=1${topic ? `&${topic}` : ''}`;
    case 'flashcard':
      return `/flashcards?new=1${topic ? `&${topic}` : ''}`;
  }
}
