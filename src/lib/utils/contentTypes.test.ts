import { CONTENT_TYPES, isContentType, newContentHref } from './contentTypes';

describe('content types', () => {
  it('lists notes, articles, trials and flashcards', () => {
    expect(CONTENT_TYPES).toEqual(['note', 'article', 'trial', 'flashcard']);
    expect(isContentType('trial')).toBe(true);
    expect(isContentType('question')).toBe(false);
    expect(isContentType(null)).toBe(false);
  });

  it('links each type to the page that creates it', () => {
    expect(newContentHref('note')).toBe('/notes/new');
    expect(newContentHref('article')).toBe('/reading?add=1');
    expect(newContentHref('trial')).toBe('/trials?new=1');
    expect(newContentHref('flashcard')).toBe('/flashcards?new=1');
  });

  it('carries the topic where the page can use it', () => {
    expect(newContentHref('note', 't1')).toBe('/notes/new?topic=t1');
    expect(newContentHref('trial', 't1')).toBe('/trials?new=1&topic=t1');
    expect(newContentHref('flashcard', 't1')).toBe('/flashcards?new=1&topic=t1');
    expect(newContentHref('article', 't1')).toBe('/reading?add=1');
  });
});
