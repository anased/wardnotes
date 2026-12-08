import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import useTopics from '@/lib/hooks/useTopics';
import TopicTree from './TopicTree';
import ContentTypeIcon from '@/components/ui/ContentTypeIcon';
import BottomSheet from '@/components/ui/BottomSheet';
import { ChevronDownIcon, FolderIcon } from './icons';

interface TopicSidebarProps {
  selectedId?: string | null;
  /** See TopicTree: without it, topics link to their page. */
  onSelect?: (id: string | null) => void;
  /**
   * Phones only (below md): picking a topic in the bottom sheet calls this
   * instead of opening the topic's page, then closes the sheet. Falls back to
   * onSelect.
   */
  onSelectInSheet?: (id: string | null) => void;
}

/**
 * The notes-area topic tree for screens without the app sidebar.
 * - Below md: a fixed-height "Topics" button that opens the tree in a bottom
 *   sheet over the page, so the content below never moves while tapping.
 * - md to lg: a collapsible panel above the content.
 * - lg and up: renders nothing (the tree lives in AppSidebar).
 */
export default function TopicSidebar({ selectedId = null, onSelect, onSelectInSheet }: TopicSidebarProps) {
  const { graph } = useTopics();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const selected = selectedId ? graph.byId.get(selectedId) : undefined;

  // A topic link (or "All trials") navigates: close the sheet on arrival
  useEffect(() => setSheetOpen(false), [pathname]);

  const sheetSelect = onSelectInSheet ?? onSelect;
  const pickInSheet = sheetSelect
    ? (id: string | null) => {
        sheetSelect(id);
        setSheetOpen(false);
      }
    : undefined;

  const trialsLink = (onClick?: () => void) => (
    <Link
      href="/trials"
      onClick={onClick}
      aria-current={pathname === '/trials' ? 'page' : undefined}
      className={`flex items-center gap-2 px-1.5 py-1 text-sm rounded-md transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${
        pathname?.startsWith('/trials')
          ? 'bg-primary-50 text-primary-800 font-medium dark:bg-primary-900/60 dark:text-primary-100'
          : 'text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-700'
      }`}
    >
      <ContentTypeIcon type="trial" className="w-4 h-4" decorative />
      All trials
    </Link>
  );

  return (
    <aside className="lg:hidden">
      {/* Phones: open the tree over the page */}
      <div className="md:hidden">
        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={sheetOpen}
          className="flex items-center w-full h-11 gap-2 px-4 text-sm bg-white rounded-lg shadow dark:bg-gray-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-600"
        >
          <FolderIcon className="flex-shrink-0 w-4 h-4 text-gray-500 dark:text-gray-400" />
          <span className="font-semibold tracking-wide text-gray-500 uppercase dark:text-gray-400">Topics</span>
          {/* On the Library the selected topic shows as a chip instead */}
          {selected && !pickInSheet && (
            <span className="min-w-0 truncate text-primary-700 dark:text-primary-300">{selected.name}</span>
          )}
          <span className="ml-auto text-xs text-gray-500 dark:text-gray-400">Browse</span>
          <ChevronDownIcon className="flex-shrink-0 w-4 h-4 text-gray-500 dark:text-gray-400" />
        </button>
        <BottomSheet
          isOpen={sheetOpen}
          onClose={() => setSheetOpen(false)}
          title="Topics"
          headerActions={
            selected && pickInSheet ? (
              <button
                type="button"
                onClick={() => pickInSheet(null)}
                className="px-2 py-1 text-sm font-medium rounded-md text-primary-600 hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:text-primary-400 dark:hover:bg-gray-700"
              >
                Clear topic
              </button>
            ) : undefined
          }
        >
          <TopicTree selectedId={selectedId} onSelect={pickInSheet} hideHeadingOnMobile />
          <div className="pt-3 mt-3 border-t border-gray-200 dark:border-gray-700">
            {trialsLink(() => setSheetOpen(false))}
          </div>
        </BottomSheet>
      </div>

      {/* Tablets: collapsible panel above the content */}
      <div className="hidden p-4 bg-white rounded-lg shadow md:block dark:bg-gray-800">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="notes-topic-tree"
          className="flex items-center justify-between w-full text-sm font-semibold tracking-wide text-gray-500 uppercase dark:text-gray-400"
        >
          <span>
            Topics
            {selected && (
              <span className="ml-2 font-normal tracking-normal normal-case text-primary-700 dark:text-primary-300">
                {selected.name}
              </span>
            )}
          </span>
          <ChevronDownIcon className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        <div id="notes-topic-tree" className={open ? 'mt-3' : 'hidden'}>
          <TopicTree selectedId={selectedId} onSelect={onSelect} hideHeadingOnMobile />
          <div className="pt-3 mt-3 border-t border-gray-200 dark:border-gray-700">{trialsLink()}</div>
        </div>
      </div>
    </aside>
  );
}
