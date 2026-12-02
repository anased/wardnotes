/**
 * Note status: a field that used to be stored as a tag ("Not answered").
 * Notes no longer have a type of their own; the old types are labels now and
 * "content type" means note / article / trial / flashcard (see contentTypes).
 */

export const NOTE_STATUSES = ['answered', 'unanswered'] as const;
export type NoteStatus = (typeof NOTE_STATUSES)[number];

export const STATUS_LABELS: Record<NoteStatus, string> = {
  answered: 'Answered',
  unanswered: 'Unanswered',
};

export function isNoteStatus(value: unknown): value is NoteStatus {
  return typeof value === 'string' && (NOTE_STATUSES as readonly string[]).includes(value);
}
