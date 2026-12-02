import { bestWordSimilarity, noteBodyText, rankNotes, scoreNote, searchTerms } from './noteSearch';

const doc = (text: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

describe('searchTerms', () => {
  it('splits on punctuation and lowercases', () => {
    expect(searchTerms('Heart-Failure, HFrEF (CURB-65)')).toEqual(['heart', 'failure', 'hfref', 'curb', '65']);
  });

  it('keeps accented letters', () => {
    expect(searchTerms('Ménière disease')).toEqual(['ménière', 'disease']);
  });
});

describe('noteBodyText', () => {
  it('reads only the text of TipTap JSON, not its keys', () => {
    const text = noteBodyText(doc('Start beta blocker'));
    expect(text).toBe('Start beta blocker');
    expect(text).not.toContain('paragraph');
  });

  it('strips tags from a plain string', () => {
    expect(noteBodyText('<p>Hello <b>world</b></p>').replace(/\s+/g, ' ').trim()).toBe('Hello world');
  });

  it('handles missing content', () => {
    expect(noteBodyText(null)).toBe('');
  });
});

describe('bestWordSimilarity', () => {
  it('is 1 for an exact word', () => {
    expect(bestWordSimilarity('pneumonia', ['acquired', 'pneumonia'])).toBe(1);
  });

  it('is high for a typo', () => {
    expect(bestWordSimilarity('pneumnia', ['pneumonia'])).toBeGreaterThan(0.5);
  });

  it('is low for an unrelated word', () => {
    expect(bestWordSimilarity('kidney', ['asthma', 'insulin'])).toBeLessThan(0.2);
  });
});

describe('rankNotes', () => {
  const notes = [
    { title: 'Ward round checklist', tags: [], content: doc('Ask about heart failure symptoms'), created_at: '2026-11-30' },
    { title: 'Management of heart failure', tags: ['Cardiology'], content: doc('ACE inhibitor'), created_at: '2026-01-01' },
    { title: 'Heart failure', tags: [], content: doc(''), created_at: '2025-06-01' },
  ];

  it('puts an exact title first, then titles with every word, then body matches', () => {
    expect(rankNotes(notes, 'heart failure').map((n) => n.title)).toEqual([
      'Heart failure',
      'Management of heart failure',
      'Ward round checklist',
    ]);
  });

  it('matches words in any order', () => {
    expect(rankNotes(notes, 'failure management heart')[0].title).toBe('Management of heart failure');
  });

  it('ranks typo matches in the title above body-only matches', () => {
    const ranked = rankNotes(
      [
        { title: 'Admission notes', content: doc('pneumonia mentioned once'), created_at: '2026-11-01' },
        { title: 'Community acquired pneumonia', content: doc(''), created_at: '2020-01-01' },
      ],
      'pnemonia community'
    );
    expect(ranked[0].title).toBe('Community acquired pneumonia');
  });

  it('ranks notes with every word above notes with some of them', () => {
    const ranked = rankNotes(
      [
        { title: 'Potassium', content: doc(''), created_at: '2026-11-01' },
        { title: 'DKA', content: doc('insulin and potassium'), created_at: '2020-01-01' },
      ],
      'insulin potassium'
    );
    expect(ranked[0].title).toBe('DKA');
  });

  it('uses tags', () => {
    const ranked = rankNotes(
      [
        { title: 'A', tags: [], created_at: '2026-11-01' },
        { title: 'B', tags: ['Nephrology'], created_at: '2020-01-01' },
      ],
      'nephrology'
    );
    expect(ranked[0].title).toBe('B');
  });

  it('keeps newest first among equal matches', () => {
    const ranked = rankNotes(
      [
        { title: 'Stroke', created_at: '2024-01-01' },
        { title: 'Stroke', created_at: '2026-01-01' },
      ],
      'stroke'
    );
    expect(ranked.map((n) => n.created_at)).toEqual(['2026-01-01', '2024-01-01']);
  });

  it('leaves the order alone for an empty query', () => {
    expect(rankNotes(notes, '  ')).toEqual(notes);
  });

  it('scores a note without content by title and tags', () => {
    expect(scoreNote({ title: 'Sepsis bundle' }, 'sepsis')).toBeGreaterThan(0);
  });
});
