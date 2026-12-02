import Link from 'next/link';
import type { Flashcard } from '@/types/flashcard';
import ContentTypeIcon from '@/components/ui/ContentTypeIcon';
import { flashcardTitle } from '@/lib/utils/contentFilters';

interface FlashcardRowProps {
  card: Pick<Flashcard, 'id' | 'card_type' | 'front_content' | 'back_content' | 'cloze_content' | 'tags' | 'note_id' | 'status'>;
  /** Deck name, when known. */
  deckName?: string;
}

/** One flashcard in a list (Library, topic page): its text, deck and labels. */
export default function FlashcardRow({ card, deckName }: FlashcardRowProps) {
  const title = flashcardTitle(card) || 'Empty card';
  const answer = card.card_type === 'front_back' ? card.back_content?.trim() : '';
  return (
    <li className="flex items-start gap-3 px-2 py-2 -mx-2 rounded-md hover:bg-gray-50 dark:hover:bg-gray-700/40">
      <span className="flex items-center justify-center flex-shrink-0 mt-0.5 rounded-md w-7 h-7 text-primary-700 bg-primary-50 dark:bg-primary-900/60 dark:text-primary-200">
        <ContentTypeIcon type="flashcard" decorative />
      </span>
      <div className="flex-1 min-w-0">
        <p className="font-medium text-gray-900 break-words line-clamp-2 dark:text-gray-100">{title}</p>
        {answer && <p className="mt-0.5 text-sm text-gray-600 line-clamp-1 dark:text-gray-400">{answer}</p>}
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-0.5 text-xs text-gray-600 dark:text-gray-400">
          <span>{card.card_type === 'cloze' ? 'Cloze' : 'Front & back'}</span>
          {deckName && <span>· {deckName}</span>}
          {card.status === 'suspended' && <span>· Suspended</span>}
          {card.note_id && (
            <Link
              href={`/notes/${card.note_id}`}
              className="text-primary-600 hover:text-primary-800 dark:text-primary-400 dark:hover:text-primary-300"
            >
              · From a note
            </Link>
          )}
          {(card.tags ?? []).map((t) => (
            <span
              key={t}
              className="px-1.5 py-0.5 rounded-full bg-gray-50 text-gray-700 ring-1 ring-gray-200 dark:bg-gray-700/60 dark:text-gray-200 dark:ring-gray-600"
            >
              {t}
            </span>
          ))}
        </p>
      </div>
    </li>
  );
}
