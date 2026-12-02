import { Note } from '@/lib/supabase/client';

interface NoteFieldBadgesProps {
  note: Pick<Note, 'status'>;
  className?: string;
  /**
   * Render the badges without a wrapper so they flow inside the parent's
   * flex row (e.g. next to the specialty on a card).
   */
  inline?: boolean;
}

/** An "Unanswered" badge when the note is an open question; nothing otherwise. */
export default function NoteFieldBadges({ note, className = '', inline = false }: NoteFieldBadgesProps) {
  if (note.status !== 'unanswered') return null;

  const badge = (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium text-amber-900 bg-amber-100 rounded dark:bg-amber-900/60 dark:text-amber-100">
      <span aria-hidden="true" className="w-1.5 h-1.5 bg-amber-600 rounded-full dark:bg-amber-300" />
      Unanswered
    </span>
  );

  if (inline) return badge;

  return <div className={`flex flex-wrap items-center gap-1.5 ${className}`}>{badge}</div>;
}
