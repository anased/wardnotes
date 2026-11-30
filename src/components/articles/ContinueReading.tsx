'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getContinueReading } from '@/lib/supabase/articleReads';
import { progressLabel } from '@/lib/articles/progress';
import type { ArticleRead } from '@/lib/articles/types';

interface ContinueReadingProps {
  /** Articles to show; when omitted, the most recent ones are loaded. */
  articles?: ArticleRead[];
  limit?: number;
  /** Heading level styling for where it sits (dashboard vs Reading inbox). */
  variant?: 'dashboard' | 'inbox';
}

/** Articles with a guide in progress, each linking straight back to its saved stop. Renders nothing if there are none. */
export default function ContinueReading({ articles, limit = 3, variant = 'inbox' }: ContinueReadingProps) {
  const [loaded, setLoaded] = useState<ArticleRead[]>([]);

  useEffect(() => {
    if (articles) return;
    let cancelled = false;
    getContinueReading(limit)
      .then((a) => !cancelled && setLoaded(a))
      // Before the Deep Read migrations are applied there's nothing to show.
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [articles, limit]);

  const list = (articles ?? loaded).slice(0, limit);
  if (list.length === 0) return null;

  return (
    <section aria-labelledby={`continue-${variant}`} className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2
          id={`continue-${variant}`}
          className={variant === 'dashboard' ? 'text-lg font-semibold text-gray-900 dark:text-gray-50' : 'text-lg font-medium'}
        >
          Continue reading
        </h2>
        {variant === 'dashboard' && (
          <Link
            href="/reading?status=reading"
            className="text-sm font-semibold text-primary-700 hover:text-primary-800 dark:text-primary-400 dark:hover:text-primary-300"
          >
            Reading list →
          </Link>
        )}
      </div>
      <ul className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))]">
        {list.map((a) => (
          <li key={a.id}>
            <Link
              href={`/reading/${a.id}`}
              className="flex flex-col h-full gap-2 p-4 transition bg-white border border-gray-200 rounded-xl hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-600 dark:bg-gray-800 dark:border-gray-700"
            >
              <span className="font-medium text-gray-900 line-clamp-2 dark:text-gray-100">{a.title}</span>
              {a.progress && (
                <>
                  <span className="text-sm text-gray-600 dark:text-gray-400">{progressLabel(a.progress)}</span>
                  <span
                    className="h-1.5 mt-auto rounded-full bg-gray-200 dark:bg-gray-700"
                    role="progressbar"
                    aria-label="Progress through the guide"
                    aria-valuemin={0}
                    aria-valuemax={a.progress.totalSteps}
                    aria-valuenow={a.progress.step + 1}
                  >
                    <span
                      className="block h-full rounded-full bg-primary-600"
                      style={{ width: `${Math.round(((a.progress.step + 1) / Math.max(1, a.progress.totalSteps)) * 100)}%` }}
                    />
                  </span>
                </>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
