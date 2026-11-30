import { continueReading, makeProgress, progressLabel, restorePage } from './progress';
import type { ArticleRead, ReadingProgress } from './types';

const progress = (p: Partial<ReadingProgress>): ReadingProgress => ({
  page: 5,
  totalPages: 28,
  updatedAt: '2026-11-30T10:00:00.000Z',
  ...p,
});

describe('restorePage', () => {
  it('reopens on the saved page, within the document', () => {
    expect(restorePage(progress({ page: 5 }), 28)).toBe(5);
    expect(restorePage(progress({ page: 40 }), 28)).toBe(28);
    expect(restorePage(null, 28)).toBe(1);
  });
});

it('makeProgress', () => {
  expect(makeProgress(3, 10, new Date('2026-11-30T12:00:00Z'))).toEqual({
    page: 3,
    totalPages: 10,
    updatedAt: '2026-11-30T12:00:00.000Z',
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
  expect(progressLabel(progress({}))).toBe('Page 5 of 28');
});
