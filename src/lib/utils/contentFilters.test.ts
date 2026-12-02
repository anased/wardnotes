import { clozePlainText, filterArticles, filterFlashcards, filterTrials, flashcardTitle } from './contentFilters';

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
    { id: 'a', card_type: 'front_back', front_content: 'tPA window?', back_content: '4.5 h', tags: ['Stroke'], topic_id: 't1' },
    { id: 'b', card_type: 'cloze', cloze_content: '{{c1::Apixaban}} is a DOAC', tags: ['Stroke', 'AF'], topic_id: null },
    { id: 'c', card_type: 'front_back', front_content: 'Seizure first line?', back_content: 'Lorazepam', tags: [] },
  ];
  const none = { q: '', tags: [], topicIds: null };

  it('keeps everything without filters', () => {
    expect(filterFlashcards(cards, none)).toHaveLength(3);
  });

  it('needs every label (ignoring case)', () => {
    expect(filterFlashcards(cards, { ...none, tags: ['stroke'] }).map((c) => c.id)).toEqual(['a', 'b']);
    expect(filterFlashcards(cards, { ...none, tags: ['Stroke', 'AF'] }).map((c) => c.id)).toEqual(['b']);
  });

  it('filters by topic; cards without a topic are left out', () => {
    expect(filterFlashcards(cards, { ...none, topicIds: new Set(['t1']) }).map((c) => c.id)).toEqual(['a']);
  });

  it('searches front, back and cloze text', () => {
    expect(filterFlashcards(cards, { ...none, q: 'lorazepam' }).map((c) => c.id)).toEqual(['c']);
    expect(filterFlashcards(cards, { ...none, q: 'apixaban doac' }).map((c) => c.id)).toEqual(['b']);
  });
});

describe('filterArticles', () => {
  const articles = [
    { id: '1', title: 'Thrombolysis in stroke', journal: 'NEJM', note_id: 'n1' },
    { id: '2', title: 'Migraine prophylaxis', journal: 'Lancet', note_id: null },
  ];

  it('searches title and journal', () => {
    expect(filterArticles(articles, 'lancet', null).map((a) => a.id)).toEqual(['2']);
  });

  it('files articles under their summary note topics', () => {
    expect(filterArticles(articles, '', new Set(['n1'])).map((a) => a.id)).toEqual(['1']);
  });
});

describe('filterTrials', () => {
  const trials = [
    { id: 'x', acronym: 'NINDS', full_name: 'tPA for stroke' },
    { id: 'y', acronym: 'ARISTOTLE', full_name: 'Apixaban vs warfarin' },
  ];

  it('searches acronym and name, and filters by topic', () => {
    expect(filterTrials(trials, 'warfarin', null, {}).map((t) => t.id)).toEqual(['y']);
    expect(filterTrials(trials, '', new Set(['t1']), { x: ['t1'] }).map((t) => t.id)).toEqual(['x']);
  });
});
