import { ReactNode, useEffect, useId, useRef, useState } from 'react';
import PremiumFeatureGate from '../premium/PremiumFeatureGate';
import { DotsIcon, TrashIcon } from '../topics/icons';

interface NoteActionsMenuProps {
  noteTitle: string;
  onGenerateFlashcards: () => void;
  onAnkiExport: () => void;
  onDelete: () => void;
}

const BoltIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
  </svg>
);

const DownloadIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
    />
  </svg>
);

const itemClass =
  'flex items-center w-full gap-3 px-4 py-3 text-sm text-left focus:outline-none hover:bg-gray-100 focus:bg-gray-100 dark:hover:bg-gray-700 dark:focus:bg-gray-700';

// PremiumFeatureGate wraps a gated item in an inline-block; stretch it to the
// menu's width and centre its PRO badge on the row.
const Gated = ({ children }: { children: ReactNode }) => (
  <div className="[&>div]:flex [&>div]:w-full [&_.absolute]:top-1/2 [&_.absolute]:-translate-y-1/2 [&_.absolute]:right-3">
    {children}
  </div>
);

/**
 * Small-screen "⋯" menu on the note page holding the secondary actions
 * (Generate Flashcards, Anki Export) and Delete, kept last and in red so it
 * isn't one stray tap away while scrolling. Premium gating matches the
 * desktop buttons: a gated item shows PRO and opens the upgrade prompt.
 */
export default function NoteActionsMenu({ noteTitle, onGenerateFlashcards, onAnkiExport, onDelete }: NoteActionsMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const onMenuKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = Array.from(rootRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const i = items.indexOf(document.activeElement as HTMLElement);
    items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
  };

  const choose = (action: () => void) => () => {
    setOpen(false);
    action();
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`More actions for ${noteTitle}`}
        className="inline-flex items-center justify-center w-10 h-10 text-gray-700 border border-gray-300 rounded-md hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700"
      >
        <DotsIcon className="w-5 h-5" />
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={`More actions for ${noteTitle}`}
          onKeyDown={onMenuKeyDown}
          className="absolute left-0 sm:left-auto sm:right-0 z-30 py-1 mt-2 overflow-hidden bg-white border border-gray-200 rounded-lg shadow-lg w-60 dark:bg-gray-800 dark:border-gray-700"
        >
          <Gated>
            <PremiumFeatureGate
              featureName="AI Flashcard Generation"
              description="Generate flashcards from your notes using AI"
              featureType="flashcard_generation"
            >
              <button type="button" role="menuitem" onClick={choose(onGenerateFlashcards)} className={`${itemClass} text-gray-800 dark:text-gray-100`}>
                <BoltIcon />
                Generate Flashcards
              </button>
            </PremiumFeatureGate>
          </Gated>
          <Gated>
            <PremiumFeatureGate
              featureName="AI Flashcard Generator (Legacy)"
              description="Generate Anki-compatible flashcards from this note (legacy export)."
            >
              <button type="button" role="menuitem" onClick={choose(onAnkiExport)} className={`${itemClass} text-gray-800 dark:text-gray-100`}>
                <DownloadIcon />
                Anki Export
              </button>
            </PremiumFeatureGate>
          </Gated>
          <div className="my-1 border-t border-gray-200 dark:border-gray-700" role="separator" />
          <button type="button" role="menuitem" onClick={choose(onDelete)} className={`${itemClass} text-red-600 dark:text-red-400`}>
            <TrashIcon />
            Delete note
          </button>
        </div>
      )}
    </div>
  );
}
