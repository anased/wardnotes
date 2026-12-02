import { CONTENT_TYPE_LABELS, ContentType, isContentType } from '@/lib/utils/contentTypes';

/** Outline icon paths (same style as the app's other inline icons). */
const PATHS: Record<ContentType, string> = {
  note: 'M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z',
  article:
    'M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253',
  trial:
    'M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z',
  flashcard: 'M4 8a2 2 0 012-2h10a2 2 0 012 2v10a2 2 0 01-2 2H6a2 2 0 01-2-2V8zm4-5h10a2 2 0 012 2v10',
};

interface ContentTypeIconProps {
  /** note, article, trial or flashcard; anything else shows as a note. */
  type: ContentType | string | null | undefined;
  className?: string;
  /** Hide from assistive tech when nearby text already says what it is. */
  decorative?: boolean;
}

/** Icon for a content type (note, article, trial, flashcard). */
export default function ContentTypeIcon({ type, className = 'w-4 h-4', decorative = false }: ContentTypeIconProps) {
  const key: ContentType = isContentType(type) ? type : 'note';
  const label = CONTENT_TYPE_LABELS[key];
  return (
    <svg
      className={className}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative || undefined}
    >
      {!decorative && <title>{label}</title>}
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={PATHS[key]} />
    </svg>
  );
}
