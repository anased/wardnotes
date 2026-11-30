'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import Select from '@/components/ui/Select';
import { FlashcardService } from '@/services/flashcard';
import type { FlashcardDeck } from '@/types/flashcard';

interface QuestionDialogProps {
  isOpen: boolean;
  onClose: () => void;
  quote: string;
  initialQuestion?: string | null;
  /** Prefilled from the highlighted text (or the AI's answer); editable. */
  initialAnswer?: string | null;
  alreadyCard?: boolean;
  /** Saves the question; with a deck, also saves it as a flashcard. */
  onSave: (question: string, answer: string, deckId: string | null) => Promise<void>;
}

/** Turn highlighted text into a question, and optionally a flashcard. */
export default function QuestionDialog({ isOpen, onClose, quote, initialQuestion, initialAnswer, alreadyCard, onSave }: QuestionDialogProps) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [decks, setDecks] = useState<FlashcardDeck[]>([]);
  const [deckId, setDeckId] = useState('');
  const [asCard, setAsCard] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setQuestion(initialQuestion ?? '');
    setAnswer(initialAnswer ?? quote);
    setError('');
    setAsCard(!alreadyCard);
    FlashcardService.getDecks()
      .then((d) => {
        setDecks(d);
        setDeckId((current) => current || d[0]?.id || '');
      })
      .catch(() => setDecks([]));
  }, [isOpen, initialQuestion, initialAnswer, quote, alreadyCard]);

  const save = async () => {
    if (!question.trim()) return setError('Write the question.');
    if (!answer.trim()) return setError('Add an answer.');
    setSaving(true);
    setError('');
    try {
      await onSave(question.trim(), answer.trim(), asCard && deckId ? deckId : null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the question.");
    } finally {
      setSaving(false);
    }
  };

  const field = 'w-full input';
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Make a question" maxWidth="max-w-lg">
      <div className="space-y-4">
        <blockquote className="pl-3 text-sm text-gray-600 border-l-4 border-orange-300 dark:text-gray-400">{quote}</blockquote>
        <label className="block">
          <span className="block mb-1 text-sm font-medium text-gray-700 dark:text-gray-300">Question</span>
          <textarea className={field} rows={2} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="e.g. Do infants with perinatal stroke need anticoagulation?" />
        </label>
        <label className="block">
          <span className="block mb-1 text-sm font-medium text-gray-700 dark:text-gray-300">Answer</span>
          <textarea className={field} rows={4} value={answer} onChange={(e) => setAnswer(e.target.value)} />
        </label>

        {alreadyCard ? (
          <p className="text-sm text-gray-600 dark:text-gray-400">This question is already a flashcard.</p>
        ) : decks.length === 0 ? (
          <p className="text-sm text-gray-600 dark:text-gray-400">
            To save it as a flashcard, create a deck on the{' '}
            <Link href="/flashcards" className="font-medium text-primary-600 dark:text-primary-400">
              Flashcards
            </Link>{' '}
            page first.
          </p>
        ) : (
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={asCard} onChange={(e) => setAsCard(e.target.checked)} />
              Save as a flashcard
            </label>
            {asCard && (
              <Select
                label="Deck"
                value={deckId}
                onChange={(e) => setDeckId(e.target.value)}
                options={decks.map((d) => ({ value: d.id, label: d.name }))}
              />
            )}
          </div>
        )}

        {error && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} isLoading={saving}>
            Save question
          </Button>
        </div>
      </div>
    </Modal>
  );
}
