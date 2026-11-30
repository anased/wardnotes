import { annotationLabel, annotationsForNote, buildSummaryNoteContent } from './note';
import type { Annotation, ArticleRead } from './types';

const ARTICLE = {
  id: 'a1',
  title: 'Stroke in Children',
  journal: 'Continuum',
  year: 2026,
  pmid: '42233825',
  doi: '10.1212/x',
  study_kind: 'review',
  primer: { bottomLine: 'Primer line.' },
  reader_note: {
    summary: 'A review of stroke in the young.',
    keyPoints: ['Dissection is common under 50.'],
    mainCaveat: 'Narrative review.',
    practiceImplication: 'Think of dissection.',
    removed: 0,
  },
} as unknown as ArticleRead;

const ann = (p: Partial<Annotation>): Annotation =>
  ({ id: 'x', source: 'user', kind: 'highlight', page: 1, quote: 'q', note: null, question: null, answer: null, created_at: '2026-11-30', ...p }) as Annotation;

describe('buildSummaryNoteContent', () => {
  it('has the AI summary, my highlights with pages and notes, questions, and source links', () => {
    const json = JSON.stringify(
      buildSummaryNoteContent(ARTICLE, [
        ann({ page: 3, quote: 'Birth trauma is not a risk factor', note: 'Myth' }),
        ann({ source: 'ai', kind: 'core_idea', quote: 'AI only' }),
        ann({ source: 'ai', kind: 'caveat', quote: 'AI with question', question: 'Why?', answer: 'Because.' }),
      ])
    );
    for (const s of ['Summary', 'A review of stroke in the young.', 'Key points', 'Main caveat: ', 'My highlights', '“Birth trauma is not a risk factor”', '(p. 3)', ' — Myth', 'Questions', 'Why?', 'Because.', 'https://pubmed.ncbi.nlm.nih.gov/42233825/']) {
      expect(json).toContain(s);
    }
    expect(json).not.toContain('AI only');
  });

  it('falls back to the primer without an AI note', () => {
    const json = JSON.stringify(buildSummaryNoteContent({ ...ARTICLE, reader_note: null }, []));
    expect(json).toContain('Primer line.');
  });
});

it('annotationsForNote keeps mine and AI questions, in page order', () => {
  const list = annotationsForNote([ann({ id: 'b', page: 5 }), ann({ id: 'a', page: 2 }), ann({ id: 'ai', source: 'ai', page: 1 })]);
  expect(list.map((a) => a.id)).toEqual(['a', 'b']);
});

it('annotationLabel', () => {
  expect(annotationLabel({ source: 'ai', kind: 'practice_point' })).toBe('Practice point');
  expect(annotationLabel({ source: 'user', kind: 'question' })).toBe('My question');
});
