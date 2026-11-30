// src/lib/articles/progress.ts
// Reading progress in the PDF reader: what to save and what to show. Pure; client-safe.
import type { ArticleRead, ReadingProgress } from './types';

/** The page to reopen on: the saved one, kept within the document. */
export function restorePage(progress: ReadingProgress | null | undefined, totalPages: number): number {
  const page = Math.floor(progress?.page ?? 1) || 1;
  return Math.min(Math.max(1, page), Math.max(1, totalPages));
}

export function makeProgress(page: number, totalPages: number, now = new Date()): ReadingProgress {
  return { page: restorePage({ page, totalPages, updatedAt: '' }, totalPages), totalPages, updatedAt: now.toISOString() };
}

/** Articles started but not finished, most recently read first. */
export function continueReading(articles: ArticleRead[]): ArticleRead[] {
  return articles
    .filter((a) => a.status === 'reading' && a.progress && a.progress.totalPages > 0)
    .sort((a, b) => (b.progress!.updatedAt ?? '').localeCompare(a.progress!.updatedAt ?? ''));
}

/** "Page 5 of 28" */
export function progressLabel(progress: ReadingProgress): string {
  return `Page ${progress.page} of ${progress.totalPages}`;
}
