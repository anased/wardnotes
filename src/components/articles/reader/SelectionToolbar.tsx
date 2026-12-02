'use client';

import { HIGHLIGHT_COLORS, type HighlightColor } from '@/lib/articles/types';
import { PICKER_COLORS } from './colors';
import type { TextSelection } from './PdfReader';

interface SelectionToolbarProps {
  selection: TextSelection;
  /** Colour the "Highlight" button uses (the last one picked). */
  color: HighlightColor;
  onHighlight: (color: HighlightColor) => void;
  onNote: () => void;
  onQuestion: () => void;
}

const WIDTH = 440;

/** Floating buttons next to selected text. */
export default function SelectionToolbar({ selection, color, onHighlight, onNote, onQuestion }: SelectionToolbarProps) {
  const left = Math.min(
    Math.max(8, selection.anchor.x - WIDTH / 2),
    (typeof window !== 'undefined' ? window.innerWidth : 800) - WIDTH - 8
  );
  const top = selection.anchor.y + 8;
  const btn =
    'px-3 h-9 text-sm font-medium text-white rounded-md hover:bg-white/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-white';
  return (
    <div
      role="toolbar"
      aria-label="Annotate selection"
      className="fixed z-40 flex items-center gap-1 p-1 bg-gray-900 rounded-lg shadow-lg dark:bg-gray-700"
      style={{ left: Math.max(8, left), top }}
      // Keep the selection while clicking the toolbar.
      onMouseDown={(e) => e.preventDefault()}
    >
      <button type="button" className={`${btn} flex items-center gap-2`} onClick={() => onHighlight(color)}>
        <span aria-hidden className="w-3 h-3 rounded-full" style={{ background: PICKER_COLORS[color].dot }} />
        Highlight
      </button>
      <div role="group" aria-label="Highlight colour" className="flex items-center gap-0.5 pr-1">
        {HIGHLIGHT_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => onHighlight(c)}
            aria-label={`Highlight in ${PICKER_COLORS[c].label.toLowerCase()}`}
            aria-pressed={c === color}
            title={PICKER_COLORS[c].label}
            className="flex items-center justify-center w-7 h-9 rounded-md hover:bg-white/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <span
              aria-hidden
              className={`w-4 h-4 rounded-full ${c === color ? 'ring-2 ring-white ring-offset-1 ring-offset-gray-900 dark:ring-offset-gray-700' : ''}`}
              style={{ background: PICKER_COLORS[c].dot }}
            />
          </button>
        ))}
      </div>
      <span aria-hidden className="w-px h-6 bg-white/20" />
      <button type="button" className={btn} onClick={onNote}>
        Add note
      </button>
      <button type="button" className={btn} onClick={onQuestion}>
        Make question
      </button>
    </div>
  );
}
