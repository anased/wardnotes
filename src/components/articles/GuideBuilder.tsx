'use client';

import { useState } from 'react';
import Button from '@/components/ui/Button';
import { useQuota } from '@/lib/hooks/useQuota';
import { requestGuide } from '@/lib/supabase/articleReads';
import { GUIDE_BUDGETS, type ArticleGuide, type GuideBudget } from '@/lib/articles/types';

const BUDGET_HINTS: Record<GuideBudget, string> = {
  10: 'Short reading plan, same full analysis',
  20: 'Design, main result and limitations',
  45: 'A close read: methods, secondary results, subgroups',
};

interface GuideBuilderProps {
  articleId: string;
  onBuilt: (guide: ArticleGuide) => void;
  /** Length of the guide the article already has: shows the smaller "different length" version. */
  currentBudget?: GuideBudget;
}

/** "Build a guide" card with a 10 / 20 / 45-minute choice. */
export default function GuideBuilder({ articleId, onBuilt, currentBudget }: GuideBuilderProps) {
  const { getRemainingUses, refreshQuota } = useQuota();
  const [budget, setBudget] = useState<GuideBudget>(currentBudget === 20 ? 10 : 20);
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(!currentBudget);
  const remaining = getRemainingUses('note_improvement');

  const build = async () => {
    setBuilding(true);
    setError('');
    try {
      onBuilt(await requestGuide(articleId, budget));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't build the guide. Please try again.");
    } finally {
      setBuilding(false);
      refreshQuota().catch(() => undefined);
    }
  };

  if (currentBudget && !open) {
    return (
      <p className="text-sm text-gray-600 dark:text-gray-400">
        This is a {currentBudget}-minute guide.{' '}
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="font-medium text-primary-600 hover:text-primary-800 dark:text-primary-400 dark:hover:text-primary-300"
        >
          Build a different length
        </button>
      </p>
    );
  }

  return (
    <section aria-labelledby="build-heading" className="p-4 space-y-4 bg-white rounded-lg shadow dark:bg-gray-800">
      <h2 id="build-heading" className="text-lg font-medium">
        {currentBudget ? 'Build a different length' : 'Reading guide'}
      </h2>
      {!currentBudget && (
        <p className="text-gray-700 dark:text-gray-300">
          Get a plan for this paper: which sections to read and what to look for, the key numbers in plain words, an
          appraisal, questions for rounds, and a short quiz.
        </p>
      )}

      <fieldset>
        <legend className="mb-2 text-sm font-medium text-gray-700 dark:text-gray-300">How much time do you have?</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {GUIDE_BUDGETS.map((b) => (
            <label
              key={b}
              className={`flex flex-col gap-0.5 p-3 rounded-lg cursor-pointer ring-1 transition
                ${
                  budget === b
                    ? 'ring-2 ring-primary-600 bg-primary-50 dark:bg-primary-900/40'
                    : 'ring-gray-200 hover:bg-gray-50 dark:ring-gray-600 dark:hover:bg-gray-700'
                }`}
            >
              <span className="flex items-center gap-2">
                <input
                  type="radio"
                  name="guide-budget"
                  value={b}
                  checked={budget === b}
                  onChange={() => setBudget(b)}
                  disabled={building}
                  className="text-primary-600"
                />
                <span className="font-semibold text-gray-900 dark:text-gray-100">
                  {b} minutes{b === currentBudget ? ' (current)' : ''}
                </span>
              </span>
              <span className="text-sm text-gray-600 pl-6 dark:text-gray-400">{BUDGET_HINTS[b]}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={build} isLoading={building} disabled={remaining === 0 || budget === currentBudget}>
          {building ? 'Building your guide…' : `Build a ${budget}-minute guide`}
        </Button>
        {currentBudget && !building && (
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
        )}
        <span className="text-sm text-gray-500 dark:text-gray-400">
          {building
            ? 'This takes a minute or two. You can keep reading.'
            : remaining === null
              ? 'Uses 1 AI-assist credit.'
              : remaining === 0
                ? "You've used this month's AI-assist credits."
                : `Uses 1 AI-assist credit (${remaining} left this month).`}
        </span>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
    </section>
  );
}
