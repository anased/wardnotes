'use client';

import { useEffect, useRef, useState } from 'react';
import { annotationLabel } from '@/lib/articles/note';
import { HIGHLIGHT_COLORS, type Annotation, type HighlightColor } from '@/lib/articles/types';
import { PICKER_COLORS, colorFor } from './colors';

export type AnnotationFilter = 'all' | 'must' | 'mine';

interface AnnotationPanelProps {
  annotations: Annotation[];
  filter: AnnotationFilter;
  onFilterChange: (f: AnnotationFilter) => void;
  activeId: string | null;
  onSelect: (a: Annotation) => void;
  onEditNote: (a: Annotation, note: string) => Promise<void>;
  onMakeQuestion: (a: Annotation) => void;
  /** Change the colour of one of the user's own highlights. */
  onRecolor?: (a: Annotation, color: HighlightColor) => Promise<void>;
  onDelete: (a: Annotation) => Promise<void>;
  /** Open the note editor on this annotation (e.g. right after "Add note" in the PDF). */
  editRequest?: { id: string; nonce: number } | null;
}

const FILTERS: { key: AnnotationFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'must', label: 'Must-read' },
  { key: 'mine', label: 'Mine' },
];

export function filterAnnotations(annotations: Annotation[], filter: AnnotationFilter): Annotation[] {
  if (filter === 'must') return annotations.filter((a) => a.source === 'ai' && a.importance === 'must');
  if (filter === 'mine') return annotations.filter((a) => a.source === 'user' || !!a.question);
  return annotations;
}

/** Highlights and annotations in page order; click one to jump to it in the PDF. */
export default function AnnotationPanel({
  annotations,
  filter,
  onFilterChange,
  activeId,
  onSelect,
  onEditNote,
  onMakeQuestion,
  onRecolor,
  onDelete,
  editRequest,
}: AnnotationPanelProps) {
  const shown = filterAnnotations(annotations, filter);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const activeRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [activeId]);

  useEffect(() => {
    if (!editRequest) return;
    const a = annotations.find((x) => x.id === editRequest.id);
    setEditing(editRequest.id);
    setDraft(a?.note ?? '');
     
  }, [editRequest]);

  const link = 'text-xs font-medium text-primary-600 hover:text-primary-800 dark:text-primary-400 dark:hover:text-primary-300';

  return (
    <section aria-labelledby="annotations-heading" className="flex flex-col h-full min-h-0 bg-white rounded-lg shadow dark:bg-gray-800">
      <div className="p-3 border-b border-gray-100 dark:border-gray-700">
        <h2 id="annotations-heading" className="mb-2 font-medium">
          Highlights &amp; notes
        </h2>
        <div role="tablist" aria-label="Show" className="flex gap-1">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              role="tab"
              aria-selected={filter === f.key}
              onClick={() => onFilterChange(f.key)}
              className={`px-2.5 h-8 rounded-full text-sm font-medium ${
                filter === f.key
                  ? 'bg-primary-600 text-white'
                  : 'text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700'
              }`}
            >
              {f.label}
              <span className="ml-1 opacity-75">{filterAnnotations(annotations, f.key).length}</span>
            </button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="p-4 text-sm text-gray-600 dark:text-gray-400">
          {filter === 'mine'
            ? 'Select text in the PDF to highlight it, add a note, or make a question.'
            : 'No highlights yet.'}
        </p>
      ) : (
        <ul className="flex-1 min-h-0 p-2 space-y-2 overflow-y-auto">
          {shown.map((a) => (
            <li
              key={a.id}
              ref={a.id === activeId ? activeRef : undefined}
              className={`p-3 rounded-lg ring-1 ${
                a.id === activeId ? 'ring-2 ring-primary-600' : 'ring-gray-200 dark:ring-gray-700'
              }`}
            >
              <button type="button" onClick={() => onSelect(a)} className="block w-full text-left">
                <span className="flex items-center gap-2 mb-1">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${colorFor(a).chip}`}>{annotationLabel(a)}</span>
                  {a.importance === 'must' && <span className="text-xs font-semibold text-gray-700 dark:text-gray-300">Must-read</span>}
                  <span className="ml-auto text-xs text-gray-500 dark:text-gray-400">p. {a.page}</span>
                </span>
                <span className="block text-sm text-gray-800 line-clamp-3 dark:text-gray-200">“{a.quote}”</span>
                {a.rects.length === 0 && a.source === 'ai' && (
                  <span className="block mt-1 text-xs text-gray-500 dark:text-gray-400">Not placed on the page yet</span>
                )}
              </button>

              {editing === a.id ? (
                <div className="mt-2 space-y-2">
                  <textarea className="w-full text-sm input" rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="Note" />
                  <div className="flex gap-3">
                    <button
                      type="button"
                      className={link}
                      onClick={async () => {
                        await onEditNote(a, draft.trim());
                        setEditing(null);
                      }}
                    >
                      Save note
                    </button>
                    <button type="button" className={link} onClick={() => setEditing(null)}>
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                a.note && <p className="mt-2 text-sm text-gray-700 dark:text-gray-300">{a.note}</p>
              )}

              {a.question && (
                <div className="p-2 mt-2 text-sm rounded-md bg-orange-50 dark:bg-orange-900/20">
                  <p className="font-medium text-gray-900 dark:text-gray-100">Q. {a.question}</p>
                  {a.answer && <p className="mt-1 text-gray-700 dark:text-gray-300">A. {a.answer}</p>}
                  {a.flashcard_id && <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Saved as a flashcard</p>}
                </div>
              )}

              <div className="flex flex-wrap gap-3 mt-2">
                <button
                  type="button"
                  className={link}
                  onClick={() => {
                    setEditing(a.id);
                    setDraft(a.note ?? '');
                  }}
                >
                  {a.note ? 'Edit note' : 'Add note'}
                </button>
                <button type="button" className={link} onClick={() => onMakeQuestion(a)}>
                  {a.question ? 'Edit question' : 'Make question'}
                </button>
                <button type="button" className="text-xs font-medium text-red-700 hover:underline dark:text-red-400" onClick={() => onDelete(a)}>
                  {a.source === 'ai' ? 'Hide' : 'Delete'}
                </button>
                {onRecolor && a.source === 'user' && a.kind === 'highlight' && (
                  <span role="group" aria-label="Highlight colour" className="flex items-center gap-1 ml-auto">
                    {HIGHLIGHT_COLORS.map((c) => {
                      const current = (a.color ?? 'yellow') === c;
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => !current && onRecolor(a, c)}
                          aria-label={`Colour ${PICKER_COLORS[c].label.toLowerCase()}`}
                          aria-pressed={current}
                          title={PICKER_COLORS[c].label}
                          className={`w-4 h-4 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-600 ${
                            current ? 'ring-2 ring-gray-700 ring-offset-1 dark:ring-gray-200 dark:ring-offset-gray-800' : ''
                          }`}
                          style={{ background: PICKER_COLORS[c].dot }}
                        />
                      );
                    })}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
