import { continueReading, makeProgress, progressLabel, restoreProgress } from './progress';
import type { ArticleGuide, ArticleRead, ReadingProgress } from './types';

const GUIDE = {
  id: 'g1',
  guide: {
    steps: [{ title: 'Design' }, { title: 'Primary result' }, { title: 'Limitations' }],
    quiz: [{ options: ['a', 'b'] }, { options: ['a', 'b', 'c'] }],
  },
} as unknown as ArticleGuide;

const progress = (p: Partial<ReadingProgress>): ReadingProgress => ({
  guideId: 'g1',
  step: 1,
  totalSteps: 3,
  stepTitle: 'Primary result',
  quizAnswers: {},
  updatedAt: '2026-11-30T10:00:00.000Z',
  ...p,
});

describe('restoreProgress', () => {
  it('restores the stop and valid answers for the same guide', () => {
    expect(restoreProgress(progress({ step: 2, quizAnswers: { '0': 1, '1': 7, '5': 0 } }), GUIDE)).toEqual({
      step: 2,
      quizAnswers: { 0: 1 },
    });
  });

  it('starts over for another guide, nothing saved, or a stop past the end', () => {
    expect(restoreProgress(progress({ guideId: 'old' }), GUIDE)).toEqual({ step: 0, quizAnswers: {} });
    expect(restoreProgress(null, GUIDE)).toEqual({ step: 0, quizAnswers: {} });
    expect(restoreProgress(progress({ step: 9 }), GUIDE).step).toBe(2);
  });
});

describe('makeProgress', () => {
  it('records the stop, its title and the answers', () => {
    expect(makeProgress(GUIDE, 1, { 1: 2 }, new Date('2026-11-30T12:00:00Z'))).toEqual({
      guideId: 'g1',
      step: 1,
      totalSteps: 3,
      stepTitle: 'Primary result',
      quizAnswers: { '1': 2 },
      updatedAt: '2026-11-30T12:00:00.000Z',
    });
  });
});

describe('continueReading', () => {
  it('lists articles being read with progress, most recent first', () => {
    const a = (id: string, status: string, p: ReadingProgress | null) => ({ id, status, progress: p }) as unknown as ArticleRead;
    const list = continueReading([
      a('old', 'reading', progress({ updatedAt: '2026-11-01T00:00:00Z' })),
      a('done', 'done', progress({})),
      a('none', 'reading', null),
      a('new', 'reading', progress({ updatedAt: '2026-11-29T00:00:00Z' })),
    ]);
    expect(list.map((x) => x.id)).toEqual(['new', 'old']);
  });
});

it('progressLabel', () => {
  expect(progressLabel(progress({}))).toBe('Stop 2 of 3 · Primary result');
});
