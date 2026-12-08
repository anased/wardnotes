import { ReactNode, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';

interface BottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Optional controls shown in the header, before the close button. */
  headerActions?: ReactNode;
}

/**
 * A panel that slides up from the bottom of the screen over the page, for
 * phones. Opening it never moves the page underneath, so taps can't land on
 * content that shifted. Escape, the backdrop and × close it.
 */
export default function BottomSheet({ isOpen, onClose, title, children, headerActions }: BottomSheetProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    // Keep the page behind still while the sheet scrolls
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [isOpen]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end bg-black/50"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="flex flex-col w-full max-h-[80vh] bg-white rounded-t-2xl shadow-xl dark:bg-gray-800 focus:outline-none motion-safe:animate-sheet-up"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="flex justify-center pt-2" aria-hidden="true">
          <span className="w-10 h-1 bg-gray-300 rounded-full dark:bg-gray-600" />
        </div>
        <div className="flex items-center justify-between gap-2 px-4 pt-2 pb-3 border-b border-gray-200 dark:border-gray-700">
          <h2 id={titleId} className="text-base font-semibold">
            {title}
          </h2>
          <div className="flex items-center gap-1">
            {headerActions}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="inline-flex items-center justify-center w-10 h-10 -mr-2 text-2xl leading-none text-gray-500 rounded-full hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:text-gray-400 dark:hover:bg-gray-700"
            >
              &times;
            </button>
          </div>
        </div>
        <div className="flex-1 px-4 py-3 overflow-y-auto overscroll-contain">{children}</div>
      </div>
    </div>,
    document.body
  );
}
