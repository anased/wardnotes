'use client';

import { Suspense, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import useAuth from '@/lib/hooks/useAuth';
import useNotes from '@/lib/hooks/useNotes';
import useTags from '@/lib/hooks/useTags';
import PageContainer from '@/components/layout/PageContainer';
import NoteCard from '@/components/notes/NoteCard';
import Select from '@/components/ui/Select';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import TagFilterCombobox, { TagFilterOption } from '@/components/ui/TagFilterCombobox';
import TopicSidebar from '@/components/topics/TopicSidebar';
import useTopics from '@/lib/hooks/useTopics';
import { getTagUsage, TagUsage } from '@/lib/supabase/client';
import { canonicalTagName, hasTag, tagsEqual } from '@/lib/utils/tagUtils';
import { STATUS_LABELS, isNoteStatus } from '@/lib/utils/noteFields';
import {
  CONTENT_TYPES,
  CONTENT_TYPE_LABELS,
  CONTENT_TYPE_PLURALS,
  ContentType,
  newContentHref,
} from '@/lib/utils/contentTypes';
import { filterArticles, filterFlashcards, filterTrials } from '@/lib/utils/contentFilters';
import { descendantIds } from '@/lib/utils/topicTree';
import ArticleRow from '@/components/articles/ArticleRow';
import TrialCard from '@/components/trials/TrialCard';
import FlashcardRow from '@/components/library/FlashcardRow';
import useTrials from '@/lib/hooks/useTrials';
import { getArticleReads } from '@/lib/supabase/articleReads';
import { getAllTrialTopicIds } from '@/lib/supabase/trials';
import { getTopicIdsFor } from '@/lib/supabase/contentTopics';
import { FlashcardService } from '@/services/flashcard';
import type { ArticleRead } from '@/lib/articles/types';
import type { Flashcard, FlashcardDeck } from '@/types/flashcard';
import {
  EMPTY_FILTERS,
  LibraryFilters,
  buildLibraryQuery,
  hasFieldFilters,
  legacyCategoryParam,
  parseLibraryParams,
} from '@/lib/utils/libraryFilters';
import { rootTopicByName } from '@/lib/utils/specialty';
import { useAnalytics } from '@/lib/analytics/useAnalytics';
import { useSubscription } from '@/lib/hooks/useSubscription';

const CHIP_CLASS =
  'inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-600';
const CHIP_ON = 'bg-primary-600 text-white';
const CHIP_OFF =
  'bg-white text-gray-700 ring-1 ring-gray-200 hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:ring-gray-700 dark:hover:bg-gray-700';

/**
 * Articles, trials and flashcards for the Library, each loaded the first time
 * the content filter needs it. Failures (e.g. a table not migrated yet) leave
 * that type empty.
 */
function useOtherContent(enabled: boolean, wanted: (type: ContentType) => boolean) {
  const [articles, setArticles] = useState<ArticleRead[] | null>(null);
  const [articleTopics, setArticleTopics] = useState<Record<string, string[]>>({});
  const [trialTopics, setTrialTopics] = useState<Record<string, string[]> | null>(null);
  const [flashcards, setFlashcards] = useState<Flashcard[] | null>(null);
  const [flashcardTopics, setFlashcardTopics] = useState<Record<string, string[]>>({});
  const [decks, setDecks] = useState<FlashcardDeck[]>([]);
  const { trials, loading: trialsLoading } = useTrials();
  const needArticles = enabled && wanted('article') && articles === null;
  const needTrials = enabled && wanted('trial') && trialTopics === null;
  const needFlashcards = enabled && wanted('flashcard') && flashcards === null;

  useEffect(() => {
    if (!needArticles) return;
    // Topics are optional: before the migration there are none
    Promise.all([getArticleReads(), getTopicIdsFor('article').catch(() => ({}))])
      .then(([list, topics]) => {
        setArticleTopics(topics);
        setArticles(list);
      })
      .catch(() => setArticles([]));
  }, [needArticles]);

  useEffect(() => {
    if (!needTrials) return;
    getAllTrialTopicIds()
      .then(setTrialTopics)
      .catch(() => setTrialTopics({}));
  }, [needTrials]);

  useEffect(() => {
    if (!needFlashcards) return;
    Promise.all([
      FlashcardService.getFlashcards(),
      FlashcardService.getDecks().catch(() => []),
      getTopicIdsFor('flashcard').catch(() => ({})),
    ])
      .then(([cards, deckList, topics]) => {
        setFlashcardTopics(topics);
        setFlashcards(cards);
        setDecks(deckList);
      })
      .catch(() => setFlashcards([]));
  }, [needFlashcards]);

  return {
    articles: articles ?? [],
    articleTopics,
    trials,
    trialTopics: trialTopics ?? {},
    flashcards: flashcards ?? [],
    flashcardTopics,
    decks,
    loading: {
      article: articles === null,
      trial: trialTopics === null || (trialsLoading && trials.length === 0),
      flashcard: flashcards === null,
    },
  };
}

const STATUS_OPTIONS = [
  { value: '', label: 'Any status' },
  { value: 'answered', label: STATUS_LABELS.answered },
  { value: 'unanswered', label: STATUS_LABELS.unanswered },
];


function NotesLibrary() {
  const { user, loading: authLoading } = useAuth();
  const {
    notes,
    loading: notesLoading,
    error,
    fetchNotes,
    filterNotes
  } = useNotes();
  const { tags } = useTags();
  const { graph: topicGraph, loading: topicsLoading } = useTopics();
  const { track } = useAnalytics();
  const { subscription } = useSubscription();
  const router = useRouter();

  // Applied filters, mirrored in the URL. Text search comes from the header
  // search box, which navigates here with ?q=.
  const [filters, setFilters] = useState<LibraryFilters>(EMPTY_FILTERS);
  const filtersRef = useRef(filters);
  filtersRef.current = filters;
  const [isSearching, setIsSearching] = useState(false);
  const qParam = (useSearchParams()?.get('q') || '').trim();
  const [tagUsage, setTagUsage] = useState<TagUsage[]>([]);
  const shows = (type: ContentType) => filters.content === '' || filters.content === type;
  const other = useOtherContent(!!user, shows);

  // Tag usage counts; refetched when the tag list changes (add/rename/delete)
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    getTagUsage()
      .then((usage) => {
        if (!cancelled) setTagUsage(usage);
      })
      .catch((err) => console.error('Error loading tag usage:', err));
    return () => {
      cancelled = true;
    };
  }, [user, tags]);

  const tagOptions: TagFilterOption[] = useMemo(() => {
    if (tagUsage.length > 0) {
      return tagUsage.map((t) => ({ name: t.name, count: t.note_count }));
    }
    return tags.map((t) => ({ name: t.name, count: null }));
  }, [tagUsage, tags]);

  /**
   * Applies filters: updates state and the URL (so views can be shared and
   * survive a refresh), then loads the matching notes.
   */
  const applyFilters = useCallback(async (next: LibraryFilters) => {
    filtersRef.current = next; // before the URL changes, so the ?q= effect sees it
    setFilters(next);
    const qs = buildLibraryQuery(next);
    window.history.replaceState(null, '', qs ? `${window.location.pathname}?${qs}` : window.location.pathname);

    try {
      // The filters narrow a text search rather than replacing it
      if (next.q || hasFieldFilters(next)) {
        await filterNotes({
          query: next.q || undefined,
          tags: next.tags,
          status: next.status || undefined,
          topicId: next.topic || undefined,
        });
      } else {
        await fetchNotes();
      }
    } catch (err) {
      console.error('Filter error:', err);
    }
  }, [filterNotes, fetchNotes]);

  const updateFilters = (changes: Partial<LibraryFilters>) => applyFilters({ ...filters, ...changes });

  useEffect(() => {
    // If not logged in, redirect to login page
    if (!authLoading && !user) {
      router.push('/auth');
    }
  }, [user, authLoading, router]);

  // Initial filters come from the URL, e.g. a tag or topic clicked on the
  // dashboard or a note page: /notes?tag=...&topic=...
  // Old ?category=Neurology links become the Neurology root topic, so those
  // wait for the topics to load.
  const initialLoadForRef = useRef<string | null>(null);
  useEffect(() => {
    if (!user || initialLoadForRef.current === user.id) return;
    const search = window.location.search;
    if (legacyCategoryParam(search) && topicsLoading) return;
    initialLoadForRef.current = user.id;
    const fromUrl = parseLibraryParams(search, (name) => rootTopicByName(topicGraph, name));
    // Searches arrive from the header search box as ?q=; run them as searches (tracked)
    if (fromUrl.q) runSearch(fromUrl);
    else applyFilters(fromUrl);
    // Only on login / first load; later changes go through the handlers
  }, [user, topicsLoading]);

  // Tags in the URL may use another spelling ("stroke"); once the tag list
  // has loaded, switch to the stored spelling so the filter matches.
  useEffect(() => {
    if (tags.length === 0 || filters.tags.length === 0) return;
    const known = tags.map((t) => t.name);
    const canonical = filters.tags.map((t) => canonicalTagName(t, known));
    if (canonical.some((t, i) => t !== filters.tags[i])) {
      applyFilters({ ...filters, tags: canonical });
    }
  }, [tags]);

  // A search from the header while this page is open changes ?q= without
  // remounting the page: run it within the current filters. (Our own URL
  // updates already match filters.q.)
  useEffect(() => {
    if (!initialLoadForRef.current || qParam === filtersRef.current.q) return;
    runSearch({ ...filtersRef.current, q: qParam });
  }, [qParam]);

  /** Applies filters that include a (new) text search, and records the search. */
  const runSearch = async (next: LibraryFilters) => {
    const q = next.q;
    try {
      setIsSearching(true);
      await applyFilters(next);

      if (q) {
        // Track search usage after search completes
        setTimeout(() => {
          track('search_used', {
            search_query: q,
            results_count: notes.length,
            subscription_status: subscription?.subscription_status === 'active' ? 'premium' : 'free'
          });
        }, 100);
      }
    } finally {
      setIsSearching(false);
    }
  };

  // Clicking a tag on a note card adds it to the tag filter
  const handleNoteTagClick = async (tag: string) => {
    if (hasTag(filters.tags, tag)) return;
    await updateFilters({ tags: [...filters.tags, tag] });
  };

  const handleClearFilters = () => {
    applyFilters(EMPTY_FILTERS);
  };

  const hasActiveFilters = hasFieldFilters(filters);
  const selectedTopic = filters.topic ? topicGraph.byId.get(filters.topic) : undefined;
  const onlyTopicFilter = !!filters.topic && !filters.status && filters.tags.length === 0;
  const topicHasSubtopics = !!filters.topic && (topicGraph.children.get(filters.topic)?.length ?? 0) > 0;
  const loading = authLoading || notesLoading || isSearching;

  // Only notes have a status.
  const applies: Record<ContentType, boolean> = {
    note: true,
    article: !filters.status,
    trial: !filters.status,
    flashcard: !filters.status,
  };
  const topicIds = useMemo(
    () => (filters.topic ? descendantIds(topicGraph, filters.topic) : null),
    [filters.topic, topicGraph]
  );
  const fieldFilters = useMemo(() => ({ q: filters.q, tags: filters.tags, topicIds }), [filters.q, filters.tags, topicIds]);
  const articleResults = useMemo(
    () => filterArticles(other.articles, fieldFilters, other.articleTopics),
    [other.articles, fieldFilters, other.articleTopics]
  );
  const trialResults = useMemo(
    () => filterTrials(other.trials, fieldFilters, other.trialTopics),
    [other.trials, fieldFilters, other.trialTopics]
  );
  const flashcardResults = useMemo(
    () => filterFlashcards(other.flashcards, fieldFilters, other.flashcardTopics),
    [other.flashcards, fieldFilters, other.flashcardTopics]
  );
  const deckNames = useMemo(() => new Map(other.decks.map((d) => [d.id, d.name])), [other.decks]);

  const counts: Record<ContentType, number | null> = {
    note: loading ? null : notes.length,
    article: !applies.article ? 0 : other.loading.article ? null : articleResults.length,
    trial: !applies.trial ? 0 : other.loading.trial ? null : trialResults.length,
    flashcard: !applies.flashcard ? 0 : other.loading.flashcard ? null : flashcardResults.length,
  };
  const isLoading = (type: ContentType) => applies[type] && counts[type] === null;
  const anyFilter = !!filters.q || hasActiveFilters;

  const notApplicableMessage = (type: ContentType) =>
    `${CONTENT_TYPE_PLURALS[type]} have no status. Clear the status filter to see ${CONTENT_TYPE_PLURALS[type].toLowerCase()}.`;

  const renderItems = (type: ContentType) => {
    switch (type) {
      case 'note':
        return (
          <div className="note-grid">
            {notes.map((note) => (
              <NoteCard key={note.id} note={note} onTagClick={handleNoteTagClick} showPreview showActions />
            ))}
          </div>
        );
      case 'article':
        return (
          <ul className="space-y-3">
            {articleResults.map((a) => (
              <ArticleRow key={a.id} article={a} />
            ))}
          </ul>
        );
      case 'trial':
        return (
          <div className="note-grid">
            {trialResults.map((t) => (
              <TrialCard
                key={t.id}
                trial={t}
                topicNames={(other.trialTopics[t.id] ?? [])
                  .map((id) => topicGraph.byId.get(id)?.name)
                  .filter((n): n is string => !!n)}
              />
            ))}
          </div>
        );
      case 'flashcard':
        return (
          <ul className="p-4 bg-white rounded-lg shadow divide-y divide-gray-100 dark:bg-gray-800 dark:divide-gray-700/60">
            {flashcardResults.map((c) => (
              <FlashcardRow key={c.id} card={c} deckName={deckNames.get(c.deck_id)} />
            ))}
          </ul>
        );
    }
  };

  const spinner = (
    <div className="flex items-center justify-center h-40">
      <Spinner size="md" color="primary" />
    </div>
  );

  /** One content type on its own (the content filter is set). */
  const renderSingle = (type: ContentType) => {
    if (type === 'note' && error) {
      return (
        <div className="p-4 text-red-700 bg-red-100 rounded-lg dark:bg-red-900 dark:text-red-200">
          Error loading notes: {error.message}
        </div>
      );
    }
    if (isLoading(type)) return spinner;
    if (!applies[type] || counts[type] === 0) {
      const plural = CONTENT_TYPE_PLURALS[type].toLowerCase();
      return (
        <div className="p-8 text-center bg-white rounded-lg shadow dark:bg-gray-800">
          <p className="mb-4 text-gray-600 dark:text-gray-400">
            {!applies[type]
              ? notApplicableMessage(type)
              : anyFilter
                ? `No ${plural} match your search criteria.`
                : `You don't have any ${plural} yet.`}
          </p>
          {anyFilter ? (
            <Button onClick={handleClearFilters} variant="outline">
              Clear Filters
            </Button>
          ) : (
            <Link href={newContentHref(type)} passHref>
              <Button variant="primary">New {CONTENT_TYPE_LABELS[type].toLowerCase()}</Button>
            </Link>
          )}
        </div>
      );
    }
    return renderItems(type);
  };

  /** Every content type, each in its own section (types with no matches are left out). */
  const renderAll = () => {
    const shown = CONTENT_TYPES.filter((t) => applies[t] && counts[t] !== 0);
    if (CONTENT_TYPES.every((t) => !isLoading(t)) && shown.length === 0) {
      return (
        <div className="p-8 text-center bg-white rounded-lg shadow dark:bg-gray-800">
          <p className="mb-4 text-gray-600 dark:text-gray-400">
            {anyFilter ? 'Nothing matches your search criteria.' : "You haven't added anything yet."}
          </p>
          {anyFilter ? (
            <Button onClick={handleClearFilters} variant="outline">
              Clear Filters
            </Button>
          ) : (
            <Link href="/notes/new" passHref>
              <Button variant="primary">Create Your First Note</Button>
            </Link>
          )}
        </div>
      );
    }
    return shown.map((type) => (
      <section key={type} aria-labelledby={`library-${type}-heading`} className="space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id={`library-${type}-heading`} className="flex items-baseline gap-2 text-lg font-medium">
            {CONTENT_TYPE_PLURALS[type]}
            {counts[type] !== null && (
              <span className="text-sm font-normal text-gray-500 tabular-nums dark:text-gray-400">{counts[type]}</span>
            )}
          </h2>
          <button
            type="button"
            onClick={() => updateFilters({ content: type })}
            className="text-sm font-medium text-primary-600 hover:text-primary-800 dark:text-primary-400 dark:hover:text-primary-300"
          >
            Only {CONTENT_TYPE_PLURALS[type].toLowerCase()}
          </button>
        </div>
        {type === 'note' && error ? (
          <div className="p-4 text-red-700 bg-red-100 rounded-lg dark:bg-red-900 dark:text-red-200">
            Error loading notes: {error.message}
          </div>
        ) : isLoading(type) ? (
          spinner
        ) : (
          renderItems(type)
        )}
      </section>
    ));
  };

  const chipButtonClass =
    'ml-1 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500';

  return (
    <PageContainer title="Library">
      <div className="grid gap-6">
        {/* Topic tree: a sidebar on large screens, a collapsible panel on tablets
            (topics open their page, which links back here, filtered), and a
            bottom sheet on phones that filters this page. */}
        <TopicSidebar
          selectedId={filters.topic || null}
          onSelectInSheet={(id) => updateFilters({ topic: id ?? '' })}
        />

        <div className="space-y-6 min-w-0">
          {/* Phones: the selected topic, above the content type row */}
          {filters.topic && (
            <div className="flex md:hidden">
              <div className="inline-flex items-center max-w-full h-9 gap-1 pl-3.5 pr-1 text-sm rounded-full bg-primary-100 dark:bg-primary-900/60">
                <span className="min-w-0 truncate">
                  <span className="text-primary-700 dark:text-primary-300">Topic: </span>
                  <Link
                    href={`/topics/${filters.topic}`}
                    className="font-medium underline-offset-2 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                  >
                    {selectedTopic?.name ?? 'Unknown topic'}
                  </Link>
                  {topicHasSubtopics && (
                    <span className="text-primary-700 dark:text-primary-300"> + subtopics</span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => updateFilters({ topic: '' })}
                  aria-label="Remove topic filter"
                  className="inline-flex items-center justify-center flex-shrink-0 w-8 h-8 text-lg leading-none rounded-full text-primary-600 hover:bg-primary-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:text-primary-300 dark:hover:bg-primary-800"
                >
                  &times;
                </button>
              </div>
            </div>
          )}

          {/* Content type */}
          <div role="group" aria-label="Filter by content type" className="flex flex-wrap gap-2">
            {(['', ...CONTENT_TYPES] as const).map((type) => {
              const active = filters.content === type;
              const count = type === '' ? null : counts[type];
              return (
                <button
                  key={type || 'all'}
                  type="button"
                  aria-pressed={active}
                  onClick={() => updateFilters({ content: type })}
                  className={`${CHIP_CLASS} ${active ? CHIP_ON : CHIP_OFF}`}
                >
                  {type === '' ? 'All' : CONTENT_TYPE_PLURALS[type]}
                  {count !== null && (
                    <span className={`tabular-nums ${active ? 'text-primary-100' : 'text-gray-500 dark:text-gray-400'}`}>
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Filters (each field carries its own bottom margin, hence pb-0) */}
          <div className="p-4 pb-0 bg-white rounded-lg shadow dark:bg-gray-800">
            <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-[minmax(0,11rem)_1fr]">
              {shows('note') && (
                <Select
                  aria-label="Status"
                  options={STATUS_OPTIONS}
                  value={filters.status}
                  onChange={(e) =>
                    updateFilters({ status: isNoteStatus(e.target.value) ? e.target.value : '' })
                  }
                />
              )}
              <div className={`mb-4 ${shows('note') ? '' : 'sm:col-span-2'}`}>
                <TagFilterCombobox
                  options={tagOptions}
                  value={filters.tags}
                  onChange={(next) => updateFilters({ tags: next })}
                />
              </div>
            </div>
          </div>

          {/* Search indicator: the header search box is the only place to type a search */}
          {filters.q && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center px-3 py-1 text-sm bg-gray-100 rounded-full dark:bg-gray-700">
                <span>
                  Search: <span className="font-medium">&ldquo;{filters.q}&rdquo;</span>
                </span>
                <button
                  onClick={() => updateFilters({ q: '' })}
                  aria-label="Clear search"
                  className={`${chipButtonClass} text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white`}
                >
                  &times;
                </button>
              </div>
            </div>
          )}

          {/* Filter indicators */}
          {hasActiveFilters && (
            // On phones the topic has its own chip above; hide the row when it's the only filter
            <div className={`${onlyTopicFilter ? 'hidden md:flex' : 'flex'} flex-wrap items-center gap-2`}>
              <span className="text-sm text-gray-600 dark:text-gray-400">
                Filtering by:
              </span>
              {filters.topic && (
                <div className="hidden md:flex items-center px-3 py-1 text-sm rounded-full bg-primary-100 dark:bg-primary-900/60">
                  <span>
                    Topic:{' '}
                    <Link
                      href={`/topics/${filters.topic}`}
                      className="underline-offset-2 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                    >
                      {selectedTopic?.name ?? 'Unknown topic'}
                    </Link>
                    {topicHasSubtopics && (
                      <span className="text-primary-700 dark:text-primary-300"> + subtopics</span>
                    )}
                  </span>
                  <button
                    onClick={() => updateFilters({ topic: '' })}
                    aria-label="Remove topic filter"
                    className={`${chipButtonClass} text-primary-600 hover:text-primary-800 dark:text-primary-300 dark:hover:text-primary-100`}
                  >
                    &times;
                  </button>
                </div>
              )}
              {filters.status && (
                <div className="flex items-center px-3 py-1 text-sm rounded-full bg-amber-100 dark:bg-amber-900/60">
                  <span>Status: {STATUS_LABELS[filters.status]}</span>
                  <button
                    onClick={() => updateFilters({ status: '' })}
                    aria-label="Remove status filter"
                    className={`${chipButtonClass} text-amber-700 hover:text-amber-900 dark:text-amber-200 dark:hover:text-white`}
                  >
                    &times;
                  </button>
                </div>
              )}
              {filters.tags.map((tag) => (
                <div key={tag} className="flex items-center px-3 py-1 text-sm bg-green-100 rounded-full dark:bg-green-900">
                  <span>Label: {tag}</span>
                  <button
                    onClick={() => updateFilters({ tags: filters.tags.filter((t) => !tagsEqual(t, tag)) })}
                    aria-label={`Remove label filter ${tag}`}
                    className={`${chipButtonClass} text-green-600 hover:text-green-800 dark:text-green-300 dark:hover:text-green-100`}
                  >
                    &times;
                  </button>
                </div>
              ))}
              {filters.tags.length > 1 && (
                <span className="text-xs text-gray-500 dark:text-gray-400">(items with all of these labels)</span>
              )}
              <button
                onClick={handleClearFilters}
                className="text-sm text-primary-600 hover:text-primary-800 dark:text-primary-400 dark:hover:text-primary-300"
              >
                Clear all filters
              </button>
            </div>
          )}

          {/* Results */}
          <div className="space-y-8">
            {filters.content === '' ? renderAll() : renderSingle(filters.content)}
          </div>

          {/* Create new note button */}
          {(filters.content === '' || filters.content === 'note') && notes.length > 0 && !loading && (
            <div className="flex justify-center mt-6">
              <Link href="/notes/new" passHref>
                <Button>
                  Create New Note
                </Button>
              </Link>
            </div>
          )}
        </div>
      </div>
    </PageContainer>
  );
}

// useSearchParams needs a Suspense boundary so the page can still be prerendered.
export default function NotesPage() {
  return (
    <Suspense fallback={null}>
      <NotesLibrary />
    </Suspense>
  );
}
