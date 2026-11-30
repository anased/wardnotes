'use client';

import type { TextSelection } from './PdfReader';

interface SelectionToolbarProps {
  selection: TextSelection;
  onHighlight: () => void;
  onNote: () => void;
  onQuestion: () => void;
}

/** Floating buttons next to selected text. */
export default function SelectionToolbar({ selection, onHighlight, onNote, onQuestion }: SelectionToolbarProps) {
  const left = Math.min(Math.max(8, selection.anchor.x - 120), (typeof window !== 'undefined' ? window.innerWidth : 800) - 260);
  const top = selection.anchor.y + 8;
  const btn =
    'px-3 h-9 text-sm font-medium text-white rounded-md hover:bg-white/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-white';
  return (
    <div
      role="toolbar"
      aria-label="Annotate selection"
      className="fixed z-40 flex gap-1 p-1 bg-gray-900 rounded-lg shadow-lg dark:bg-gray-700"
      style={{ left, top }}
      // Keep the selection while clicking the toolbar.
      onMouseDown={(e) => e.preventDefault()}
    >
      <button type="button" className={btn} onClick={onHighlight}>
        Highlight
      </button>
      <button type="button" className={btn} onClick={onNote}>
        Add note
      </button>
      <button type="button" className={btn} onClick={onQuestion}>
        Make question
      </button>
    </div>
  );
}
