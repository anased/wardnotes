'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Button from '@/components/ui/Button';
import NoteTopicPicker from '@/components/topics/NoteTopicPicker';
import TrialFormModal from '@/components/trials/TrialFormModal';
import { ensurePrimary, withTopicIds, type NoteTopicLink } from '@/lib/utils/noteTopicLinks';
import { getTopicIdsFor } from '@/lib/supabase/contentTopics';
import { annotationsForNote } from '@/lib/articles/note';
import { saveSummaryNote, setArticleTrial } from '@/lib/supabase/articleReads';
import type { Annotation, ArticleRead } from '@/lib/articles/types';

interface NotePanelProps {
  article: ArticleRead;
  annotations: Annotation[];
  onChange: (patch: Partial<ArticleRead>) => void;
}

const linkClass = 'font-medium text-primary-600 hover:text-primary-800 dark:text-primary-400 dark:hover:text-primary-300';

/** The end-of-article note (AI summary + the reader's own annotations), saved as a WardNotes note. */
export default function NotePanel({ article, annotations, onChange }: NotePanelProps) {
  const [topics, setTopics] = useState<NoteTopicLink[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [trialOpen, setTrialOpen] = useState(false);
  const note = article.reader_note;
  const mine = annotationsForNote(annotations);
  const isTrial = article.study_kind === 'rct' || article.study_kind === 'trial';

  // The note starts under the article's topics (it can be changed before saving)
  const [topicsTouched, setTopicsTouched] = useState(false);
  useEffect(() => {
    if (article.note_id || topicsTouched) return;
    let cancelled = false;
    getTopicIdsFor('article', [article.id])
      .then((byId) => {
        if (!cancelled && !topicsTouched) setTopics(withTopicIds([], byId[article.id] ?? []));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [article.id, article.note_id]);

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const { noteId } = await saveSummaryNote(article, annotations, ensurePrimary(topics));
      onChange({ note_id: noteId });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the note.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-labelledby="note-heading" className="p-5 space-y-4 bg-white rounded-lg shadow dark:bg-gray-800">
      <h2 id="note-heading" className="text-lg font-medium">
        Your note on this article
      </h2>

      {note ? (
        <div className="space-y-3 text-gray-800 dark:text-gray-200">
          <p>{note.summary}</p>
          {note.keyPoints.length > 0 && (
            <ul className="space-y-1 list-disc list-inside">
              {note.keyPoints.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          )}
          {note.mainCaveat && (
            <p>
              <span className="font-semibold">Main caveat: </span>
              {note.mainCaveat}
            </p>
          )}
          {note.practiceImplication && (
            <p>
              <span className="font-semibold">Practice implication: </span>
              {note.practiceImplication}
            </p>
          )}
          <p className="text-xs text-gray-500 dark:text-gray-400">AI-written from the article; numbers were checked against the PDF.</p>
        </div>
      ) : (
        <p className="text-sm text-gray-600 dark:text-gray-400">
          The AI summary appears here once the article is highlighted. Your own highlights, notes and questions are added below it.
        </p>
      )}

      <p className="text-sm text-gray-600 dark:text-gray-400">
        {mine.length === 0
          ? 'Your highlights, notes and questions will be included when you save.'
          : `Includes ${mine.length} of your highlight${mine.length === 1 ? '' : 's'}, notes and questions.`}
      </p>

      {article.note_id ? (
        <p className="text-sm text-gray-700 dark:text-gray-300">
          Saved.{' '}
          <Link href={`/notes/${article.note_id}`} className={linkClass}>
            Open the note
          </Link>
        </p>
      ) : (
        <>
          <NoteTopicPicker
            value={topics}
            onChange={(next) => {
              setTopicsTouched(true);
              setTopics(next);
            }}
            label="Topics (optional)"
          />
          <Button onClick={save} isLoading={saving}>
            Save note
          </Button>
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}

      {isTrial && (
        <div className="pt-4 space-y-2 border-t border-gray-100 dark:border-gray-700">
          <h3 className="font-medium">Trial record</h3>
          {article.trial_id ? (
            <p className="text-sm text-gray-700 dark:text-gray-300">
              Saved.{' '}
              <Link href={`/trials/${article.trial_id}`} className={linkClass}>
                Open the trial
              </Link>
            </p>
          ) : (
            <Button variant="outline" onClick={() => setTrialOpen(true)}>
              Create trial record
            </Button>
          )}
          <TrialFormModal
            isOpen={trialOpen}
            onClose={() => setTrialOpen(false)}
            defaultSource={article.pmid ?? article.doi ?? ''}
            onSaved={async (trial) => {
              await setArticleTrial(article.id, trial.id).catch((err) => console.error('Error linking trial:', err));
              onChange({ trial_id: trial.id });
            }}
          />
        </div>
      )}
    </section>
  );
}
