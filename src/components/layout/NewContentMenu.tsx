'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import ContentTypeIcon from '@/components/ui/ContentTypeIcon';
import { CONTENT_TYPES, CONTENT_TYPE_LABELS, ContentType, newContentHref } from '@/lib/utils/contentTypes';

const DESCRIPTIONS: Record<ContentType, string> = {
  note: 'Write a note',
  article: 'Add an article to read',
  trial: 'Record a clinical trial',
  flashcard: 'Make a flashcard',
};

interface NewContentMenuProps {
  /** File the new note, trial or flashcard under this topic. */
  topicId?: string | null;
  /** Classes for the trigger button. */
  buttonClassName: string;
  /** What the trigger shows (text and/or icon). */
  children: ReactNode;
  /** Accessible name when the trigger shows no text. */
  ariaLabel?: string;
  /** Open below (default) or above the button (e.g. in a bottom bar). */
  placement?: 'down' | 'up';
  /** Which edge of the button the menu lines up with. */
  align?: 'left' | 'right';
  /** Classes for the wrapper (e.g. to stretch it in a nav bar). */
  className?: string;
}

/**
 * "New" button with a menu of content types (note, article, trial,
 * flashcard); each opens the page that creates it.
 */
export default function NewContentMenu({
  topicId,
  buttonClassName,
  children,
  ariaLabel,
  placement = 'down',
  align = 'right',
  className = '',
}: NewContentMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    // Focus the first choice so the menu works from the keyboard
    itemRefs.current[0]?.focus();
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  };

  const onMenuKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const items = itemRefs.current.filter((el): el is HTMLAnchorElement => !!el);
    const index = items.indexOf(document.activeElement as HTMLAnchorElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      close(true);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(index + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(index - 1 + items.length) % items.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1]?.focus();
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={ariaLabel}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={buttonClassName}
      >
        {children}
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="New content"
          onKeyDown={onMenuKeyDown}
          className={`absolute z-30 w-64 py-1 bg-white border border-gray-200 rounded-lg shadow-lg dark:bg-gray-800 dark:border-gray-700
            ${placement === 'up' ? 'bottom-full mb-2' : 'top-full mt-2'} ${align === 'right' ? 'right-0' : 'left-0'}`}
        >
          {CONTENT_TYPES.map((type, i) => (
            <Link
              key={type}
              ref={(el) => {
                itemRefs.current[i] = el;
              }}
              href={newContentHref(type, topicId)}
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-start gap-3 px-4 py-2.5 text-left text-gray-700 hover:bg-gray-100 focus:outline-none focus-visible:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-700 dark:focus-visible:bg-gray-700"
            >
              <span className="flex items-center justify-center flex-shrink-0 rounded-md w-8 h-8 text-primary-700 bg-primary-50 dark:bg-primary-900/60 dark:text-primary-200">
                <ContentTypeIcon type={type} decorative />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{CONTENT_TYPE_LABELS[type]}</span>
                <span className="block text-xs text-gray-500 dark:text-gray-400">{DESCRIPTIONS[type]}</span>
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
