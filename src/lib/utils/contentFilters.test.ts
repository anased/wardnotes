import { clozePlainText, filterArticles, filterFlashcards, filterTrials, flashcardTitle } from './contentFilters';

const none = { q: '', tags: [], topicIds: null };

describe('clozePlainText / flashcardTitle', () => {
  it('shows cloze answers in place', () => {
    expect(clozePlainText('Give {{c1::aspirin::drug}} for {{c2::stroke}}')).toBe('Give aspirin for stroke');
  });

  it('uses the front of front/back cards', () => {
    expect(flashcardTitle({ card_type: 'front_back', front_content: ' Q? ' })).toBe('Q?');
    expect(flashcardTitle({ card_type: 'cloze', cloze_content: '{{c1::tPA}} window' })).toBe('tPA window');
  });
});

describe('filterFlashcards', () => {
  const cards = [
    { id: 'a', card_type: 'front_back', front_content: 'tPA window?', back_content: '4.5 h', tags: ['Stroke'] },
    { id: 'b', card_type: 'cloze', cloze_content: '{{c1::Apixaban}} is a DOAC', tags: ['Stroke', 'AF'] },
    { id: 'c', card_type: 'front_back', front_content: 'Seizure first line?', back_content: 'Lorazepam', tags: [] },
  ];
  const topicsOf = { a: ['t1'], b: ['t2', 't3'] };

  it('keeps everything without filters', () => {
    expect(filterFlashcards(cards, none, topicsOf)).toHaveLength(3);
  });

  it('needs every label (ignoring case)', () => {
    expect(filterFlashcards(cards, { ...none, tags: ['stroke'] }, topicsOf).map((c) => c.id)).toEqual(['a', 'b']);
    expect(filterFlashcards(cards, { ...none, tags: ['Stroke', 'AF'] }, topicsOf).map((c) => c.id)).toEqual(['b']);
  });

  it('matches any of a card’s topics; cards without topics are left out', () => {
    expect(filterFlashcards(cards, { ...none, topicIds: new Set(['t1']) }, topicsOf).map((c) => c.id)).toEqual(['a']);
    expect(filterFlashcards(cards, { ...none, topicIds: new Set(['t3']) }, topicsOf).map((c) => c.id)).toEqual(['b']);
  });

  it('searches front, back and cloze text', () => {
    expect(filterFlashcards(cards, { ...none, q: 'lorazepam' }, topicsOf).map((c) => c.id)).toEqual(['c']);
    expect(filterFlashcards(cards, { ...none, q: 'apixaban doac' }, topicsOf).map((c) => c.id)).toEqual(['b']);
  });
});

describe('filterArticles', () => {
  const articles = [
    { id: '1', title: 'Thrombolysis in stroke', journal: 'NEJM', tags: ['must read'] },
    { id: '2', title: 'Migraine prophylaxis', journal: 'Lancet', tags: [] },
  ];

  it('searches title and journal', () => {
    expect(filterArticles(articles, { ...none, q: 'lancet' }, {}).map((a) => a.id)).toEqual(['2']);
  });

  it('filters by the article’s own topics and labels', () => {
    expect(filterArticles(articles, { ...none, topicIds: new Set(['t1']) }, { '2': ['t1'] }).map((a) => a.id)).toEqual(['2']);
    expect(filterArticles(articles, { ...none, tags: ['Must Read'] }, {}).map((a) => a.id)).toEqual(['1']);
  });
});

describe('filterTrials', () => {
  const trials = [
    { id: 'x', acronym: 'NINDS', full_name: 'tPA for stroke', tags: ['landmark'] },
    { id: 'y', acronym: 'ARISTOTLE', full_name: 'Apixaban vs warfarin' },
  ];

  it('searches acronym and name, and filters by topic and label', () => {
    expect(filterTrials(trials, { ...none, q: 'warfarin' }, {}).map((t) => t.id)).toEqual(['y']);
    expect(filterTrials(trials, { ...none, topicIds: new Set(['t1']) }, { x: ['t1'] }).map((t) => t.id)).toEqual(['x']);
    expect(filterTrials(trials, { ...none, tags: ['landmark'] }, {}).map((t) => t.id)).toEqual(['x']);
  });
});
