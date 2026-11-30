// src/lib/articles/progress.ts
// Reading progress in a guide: what to restore and what to save. Pure; client-safe.
import type { ArticleGuide, ArticleRead, ReadingProgress } from './types';

/** Where to resume this guide: the saved stop and quiz answers, if they belong to it. */
export function restoreProgress(
  progress: ReadingProgress | null | undefined,
  guide: ArticleGuide
): { step: number; quizAnswers: Record<number, number> } {
  if (!progress || progress.guideId !== guide.id) return { step: 0, quizAnswers: {} };
  const last = Math.max(0, guide.guide.steps.length - 1);
  const step = Math.min(Math.max(0, Math.floor(progress.step) || 0), last);
  const quizAnswers: Record<number, number> = {};
  for (const [k, v] of Object.entries(progress.quizAnswers ?? {})) {
    const i = Number(k);
    const q = guide.guide.quiz[i];
    if (q && Number.isInteger(v) && v >= 0 && v < q.options.length) quizAnswers[i] = v;
  }
  return { step, quizAnswers };
}

/** The progress record to store after the reader moves or answers. */
export function makeProgress(
  guide: ArticleGuide,
  step: number,
  quizAnswers: Record<number, number>,
  now = new Date()
): ReadingProgress {
  const steps = guide.guide.steps;
  const index = Math.min(Math.max(0, step), Math.max(0, steps.length - 1));
  return {
    guideId: guide.id,
    step: index,
    totalSteps: steps.length,
    stepTitle: steps[index]?.title ?? '',
    quizAnswers: Object.fromEntries(Object.entries(quizAnswers).map(([k, v]) => [String(k), v])),
    updatedAt: now.toISOString(),
  };
}

/** Articles started but not finished, most recently read first. */
export function continueReading(articles: ArticleRead[]): ArticleRead[] {
  return articles
    .filter((a) => a.status === 'reading' && a.progress && a.progress.totalSteps > 0)
    .sort((a, b) => (b.progress!.updatedAt ?? '').localeCompare(a.progress!.updatedAt ?? ''));
}

/** "Stop 3 of 5 · Primary result" */
export function progressLabel(progress: ReadingProgress): string {
  const stop = `Stop ${progress.step + 1} of ${progress.totalSteps}`;
  return progress.stepTitle ? `${stop} · ${progress.stepTitle}` : stop;
}
