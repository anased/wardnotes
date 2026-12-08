'use client';

import { Fragment, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import useAuth from '@/lib/hooks/useAuth';
import useTopics from '@/lib/hooks/useTopics';
import PageContainer from '@/components/layout/PageContainer';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import TopicSidebar from '@/components/topics/TopicSidebar';
import TopicFormModal from '@/components/topics/TopicFormModal';
import SectionManagerModal from '@/components/topics/SectionManagerModal';
import TopicNoteRow from '@/components/topics/TopicNoteRow';
import { FolderIcon, PencilIcon, PlusIcon } from '@/components/topics/icons';
import { supabase } from '@/lib/supabase/client';
import {
  TopicNoteLink,
  TopicSection,
  getPrimaryTopicIds,
  getTopicNotes,
  getTopicSections,
  moveNoteToSection,
} from '@/lib/supabase/topicSections';
import { groupBySection } from '@/lib/utils/topicSections';
import {
  TopicTrialLink,
  getTopicTrials,
  linkTrialToTopic,
  moveTrialToSection,
  unlinkTrialFromTopic,
} from '@/lib/supabase/trials';
import { trialLabel } from '@/lib/utils/trials';
import LinkTrialModal from '@/components/trials/LinkTrialModal';
import MoveToSectionMenu from '@/components/topics/MoveToSectionMenu';
import ContentTypeIcon from '@/components/ui/ContentTypeIcon';
import useTrials from '@/lib/hooks/useTrials';
import { ancestorPaths, childIds } from '@/lib/utils/topicTree';
import NewContentMenu from '@/components/layout/NewContentMenu';
import ArticleRow from '@/components/articles/ArticleRow';
import FlashcardRow from '@/components/library/FlashcardRow';
import { getArticlesByIds } from '@/lib/supabase/articleReads';
import { getItemIdsInTopics } from '@/lib/supabase/contentTopics';
import { FlashcardService } from '@/services/flashcard';
import { newContentHref } from '@/lib/utils/contentTypes';
import type { ArticleRead } from '@/lib/articles/types';
import type { Flashcard, FlashcardDeck } from '@/types/flashcard';

const ACTION_LINK =
  'inline-flex items-center gap-1 text-sm font-medium text-primary-600 hover:text-primary-800 focus:outline-none focus-visible:underline dark:text-primary-400 dark:hover:text-primary-300';

/** "3 notes", "1 article", ... */
function countLabel(n: number, singular: string): string {
  return `${n} ${singular}${n === 1 ? '' : 's'}`;
}

/** Heading row of a content-type section: title, count and actions. */
function SectionHeading({ id, title, count, children }: { id: string; title: string; count: number; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id={id} className="flex items-baseline gap-2 text-lg font-medium">
        {title}
        <span className="text-sm font-normal text-gray-500 tabular-nums dark:text-gray-400">{count}</span>
      </h2>
      {children && <div className="flex flex-wrap items-center gap-4">{children}</div>}
    </div>
  );
}

export default function TopicPage() {
  const { user, loading: authLoading } = useAuth();
  const { graph, noteCounts, loading: topicsLoading, refreshCounts } = useTopics();
  const params = useParams();
  const router = useRouter();
  const topicId = typeof params.id === 'string' ? params.id : '';
  const topic = graph.byId.get(topicId);

  const [sections, setSections] = useState<TopicSection[]>([]);
  const [links, setLinks] = useState<TopicNoteLink[]>([]);
  const [primaryOf, setPrimaryOf] = useState<Record<string, string>>({});
  const [withSubtopicsCount, setWithSubtopicsCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [movingNoteId, setMovingNoteId] = useState<string | null>(null);
  const [showEdit, setShowEdit] = useState(false);
  const [showSections, setShowSections] = useState(false);
  const [trialLinks, setTrialLinks] = useState<TopicTrialLink[]>([]);
  const [showLinkTrial, setShowLinkTrial] = useState(false);
  const { byId: trialsById } = useTrials();
  const [articles, setArticles] = useState<ArticleRead[]>([]);
  const [flashcards, setFlashcards] = useState<Flashcard[]>([]);
  const [decks, setDecks] = useState<FlashcardDeck[]>([]);

  useEffect(() => {
    if (!authLoading && !user) router.push('/auth');
  }, [user, authLoading, router]);

  /** Loads sections and notes; `quiet` keeps the current list on screen meanwhile. */
  const load = useCallback(async (quiet = false) => {
    if (!user || !topicId) return;
    try {
      if (!quiet) setLoading(true);
      setError(null);
      // Articles, flashcards and decks are optional extras: if they fail (e.g.
      // a migration not applied yet) the topic still shows its notes and trials.
      const [secs, noteLinks, total, trialRows, cards, articleRows, deckList] = await Promise.all([
        getTopicSections(topicId),
        getTopicNotes(topicId),
        supabase.rpc('notes_in_topic', { p_topic_id: topicId }, { count: 'exact', head: true }),
        getTopicTrials(topicId),
        getItemIdsInTopics('flashcard', [topicId])
          .then((ids) => FlashcardService.getFlashcards({ ids }))
          .catch((err) => {
            console.error('Error loading topic flashcards:', err);
            return [] as Flashcard[];
          }),
        getItemIdsInTopics('article', [topicId])
          .then(getArticlesByIds)
          .catch((err) => {
            console.error('Error loading topic articles:', err);
            return [] as ArticleRead[];
          }),
        FlashcardService.getDecks().catch(() => [] as FlashcardDeck[]),
      ]);
      setFlashcards(cards);
      setArticles(articleRows);
      setDecks(deckList);
      setSections(secs);
      setLinks(noteLinks);
      setTrialLinks(trialRows);
      setWithSubtopicsCount(total.error ? null : total.count ?? null);
      const notPrimaryHere = noteLinks.filter((l) => !l.is_primary).map((l) => l.note.id);
      setPrimaryOf(await getPrimaryTopicIds(notPrimaryHere));
    } catch (err) {
      console.error('Error loading topic:', err);
      setError('Failed to load this topic.');
    } finally {
      setLoading(false);
    }
  }, [user, topicId]);

  useEffect(() => {
    load();
  }, [load]);

  const groups = useMemo(() => groupBySection(sections, links), [sections, links]);
  const deckNames = useMemo(() => new Map(decks.map((d) => [d.id, d.name])), [decks]);
  const sectionCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const l of [...links, ...trialLinks]) if (l.section_id) counts[l.section_id] = (counts[l.section_id] ?? 0) + 1;
    return counts;
  }, [links, trialLinks]);

  const handleMoveTrial = async (trialId: string, sectionId: string | null) => {
    const previous = trialLinks;
    setTrialLinks((ts) => ts.map((t) => (t.trial.id === trialId ? { ...t, section_id: sectionId } : t)));
    try {
      await moveTrialToSection(trialId, topicId, sectionId);
    } catch (err) {
      console.error('Error moving trial:', err);
      setTrialLinks(previous);
      setError('Could not move the trial. Please try again.');
    }
  };

  const handleUnlinkTrial = async (trialId: string) => {
    const previous = trialLinks;
    setTrialLinks((ts) => ts.filter((t) => t.trial.id !== trialId));
    try {
      await unlinkTrialFromTopic(trialId, topicId);
    } catch (err) {
      console.error('Error unlinking trial:', err);
      setTrialLinks(previous);
      setError('Could not remove the trial. Please try again.');
    }
  };

  const handleMove = async (noteId: string, sectionId: string | null) => {
    const previous = links;
    setMovingNoteId(noteId);
    setLinks((ls) => ls.map((l) => (l.note.id === noteId ? { ...l, section_id: sectionId } : l)));
    try {
      await moveNoteToSection(noteId, topicId, sectionId);
    } catch (err) {
      console.error('Error moving note:', err);
      setLinks(previous);
      setError('Could not move the note. Please try again.');
    } finally {
      setMovingNoteId(null);
    }
  };

  if (authLoading || (topicsLoading && !topic)) {
    return (
      <PageContainer>
        <div className="flex items-center justify-center h-64">
          <Spinner size="md" color="primary" />
        </div>
      </PageContainer>
    );
  }

  if (!topic) {
    return (
      <PageContainer title="Topic Not Found">
        <div className="p-4 text-yellow-700 bg-yellow-100 rounded-lg dark:bg-yellow-900 dark:text-yellow-200">
          The requested topic could not be found.{' '}
          <Link href="/notes" className="underline">
            Back to the library
          </Link>
        </div>
      </PageContainer>
    );
  }

  const paths = ancestorPaths(graph, topic.id);
  const [mainPath, ...otherPaths] = paths;
  const nameOf = (id: string) => graph.byId.get(id)?.name ?? '';
  const subtopics = childIds(graph, topic.id);
  const directCount = links.length || noteCounts[topic.id] || 0;
  const subtopicExtra = withSubtopicsCount !== null ? withSubtopicsCount - directCount : 0;

  const renderPath = (path: string[], linkLast: boolean) =>
    path.map((id, i) => (
      <Fragment key={id}>
        {i > 0 && (
          <span aria-hidden="true" className="mx-1.5 text-gray-400 dark:text-gray-500">
            ›
          </span>
        )}
        {i === path.length - 1 && !linkLast ? (
          <span aria-current="page" className="text-gray-700 dark:text-gray-300">
            {nameOf(id)}
          </span>
        ) : (
          <Link
            href={`/topics/${id}`}
            className="hover:text-primary-700 hover:underline dark:hover:text-primary-300"
          >
            {nameOf(id)}
          </Link>
        )}
      </Fragment>
    ));

  return (
    <PageContainer>
      <div className="grid gap-6">
        <TopicSidebar selectedId={topic.id} />

        <div className="min-w-0 space-y-6">
          {/* Header */}
          <div>
            {mainPath && mainPath.length > 1 && (
              <nav aria-label="Breadcrumb" className="mb-2 text-sm text-gray-500 dark:text-gray-400">
                {renderPath(mainPath, false)}
              </nav>
            )}
            {otherPaths.length > 0 && (
              <p className="mb-2 text-sm text-gray-500 dark:text-gray-400">
                Also in:{' '}
                {otherPaths.map((p, i) => (
                  <Fragment key={p.join('/')}>
                    {i > 0 && '; '}
                    {renderPath(p.slice(0, -1), true)}
                  </Fragment>
                ))}
              </p>
            )}

            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <h1 className="text-2xl font-bold break-words">{topic.name}</h1>
                <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
                  {countLabel(directCount, 'note')}
                  {!loading && (
                    <>
                      {' · '}
                      {countLabel(trialLinks.length, 'trial')}
                      {' · '}
                      {countLabel(articles.length, 'article')}
                      {' · '}
                      {countLabel(flashcards.length, 'flashcard')}
                    </>
                  )}
                  {subtopicExtra > 0 && (
                    <>
                      {' · '}
                      <Link
                        href={`/notes?topic=${topic.id}`}
                        className="text-primary-600 hover:text-primary-800 dark:text-primary-400 dark:hover:text-primary-300"
                      >
                        {withSubtopicsCount} notes including subtopics
                      </Link>
                    </>
                  )}
                  {topic.aliases.length > 0 && <> · Also known as {topic.aliases.join(', ')}</>}
                </p>
              </div>
              <div className="flex flex-wrap flex-shrink-0 gap-2">
                <Link
                  href={`/notes?topic=${topic.id}`}
                  passHref
                  title={subtopics.length > 0 ? `Notes in ${topic.name} and its subtopics` : `Notes in ${topic.name}`}
                >
                  <Button variant="outline" className="inline-flex items-center">
                    <FolderIcon className="w-4 h-4 mr-2" />
                    {/* Phones already show Library as the current tab here */}
                    <span className="md:hidden">Show all items</span>
                    <span className="hidden md:inline">View in Library</span>
                  </Button>
                </Link>
                <Button variant="outline" onClick={() => setShowEdit(true)} className="inline-flex items-center">
                  <PencilIcon className="w-4 h-4 mr-2" />
                  Edit
                </Button>
                <NewContentMenu
                  topicId={topic.id}
                  buttonClassName="inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-white rounded-md bg-primary-600 hover:bg-primary-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-800"
                >
                  <PlusIcon className="w-4 h-4 mr-2" />
                  New content
                  <svg aria-hidden="true" className="w-4 h-4 ml-1.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </NewContentMenu>
              </div>
            </div>

            {topic.description && (
              <p className="mt-3 text-gray-700 dark:text-gray-300">{topic.description}</p>
            )}

            {subtopics.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 mt-4" aria-label="Subtopics">
                <span className="text-sm text-gray-600 dark:text-gray-400">Subtopics:</span>
                {subtopics.map((id) => (
                  <Link
                    key={id}
                    href={`/topics/${id}`}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 text-sm text-gray-700 rounded-full bg-gray-50 ring-1 ring-gray-200 transition hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-600 dark:bg-gray-700/60 dark:text-gray-200 dark:ring-gray-600 dark:hover:bg-gray-700"
                  >
                    {nameOf(id)}
                    {(noteCounts[id] ?? 0) > 0 && (
                      <span className="text-xs text-gray-500 tabular-nums dark:text-gray-400">{noteCounts[id]}</span>
                    )}
                  </Link>
                ))}
              </div>
            )}
          </div>

          {error && (
            <div className="p-4 text-red-700 bg-red-100 rounded-lg dark:bg-red-900 dark:text-red-200">{error}</div>
          )}

          {/* Notes, in the topic's sections */}
          <section aria-labelledby="topic-notes-heading" className="space-y-3">
            <SectionHeading id="topic-notes-heading" title="Notes" count={links.length}>
              <Link href={newContentHref('note', topic.id)} className={ACTION_LINK}>
                <PlusIcon className="w-4 h-4" />
                New note
              </Link>
              <button type="button" onClick={() => setShowSections(true)} className={ACTION_LINK}>
                <PlusIcon className="w-4 h-4" />
                Add section
              </button>
            </SectionHeading>

            {loading ? (
              <div className="flex items-center justify-center h-40">
                <Spinner size="md" color="primary" />
              </div>
            ) : groups.length === 0 ? (
              <div className="p-8 text-center bg-white rounded-lg shadow dark:bg-gray-800">
                <p className="text-gray-600 dark:text-gray-400">
                  No notes are filed under {topic.name} yet.
                  {subtopicExtra > 0 && (
                    <>
                      {' '}
                      <Link
                        href={`/notes?topic=${topic.id}`}
                        className="text-primary-600 hover:text-primary-800 dark:text-primary-400 dark:hover:text-primary-300"
                      >
                        See the {subtopicExtra} {subtopicExtra === 1 ? 'note' : 'notes'} in its subtopics
                      </Link>
                    </>
                  )}
                </p>
                <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
                  Use &ldquo;New note&rdquo;, or add this topic to an existing note in the note editor.
                </p>
              </div>
            ) : (
              groups.map((group) => (
                <section
                  key={group.section?.id ?? 'unsorted'}
                  aria-labelledby={`section-${group.section?.id ?? 'unsorted'}`}
                  className="p-4 bg-white rounded-lg shadow dark:bg-gray-800"
                >
                  <h3
                    id={`section-${group.section?.id ?? 'unsorted'}`}
                    className="flex items-baseline gap-2 mb-2 text-base font-semibold md:text-base"
                  >
                    <span className={group.section ? '' : 'text-gray-600 dark:text-gray-300'}>
                      {group.section?.name ?? 'Unsorted'}
                    </span>
                    <span className="text-xs font-normal text-gray-500 tabular-nums dark:text-gray-400">
                      {group.items.length}
                    </span>
                  </h3>
                  <ul className="divide-y divide-gray-100 dark:divide-gray-700/60">
                    {group.items.map((l) => {
                      const primaryId = primaryOf[l.note.id];
                      return (
                        <TopicNoteRow
                          key={l.note.id}
                          note={l.note}
                          sections={sections}
                          sectionId={l.section_id}
                          isPrimary={l.is_primary}
                          primaryElsewhere={
                            !l.is_primary && primaryId && graph.byId.has(primaryId)
                              ? { id: primaryId, name: nameOf(primaryId) }
                              : null
                          }
                          onMove={(sectionId) => handleMove(l.note.id, sectionId)}
                          moving={movingNoteId === l.note.id}
                        />
                      );
                    })}
                  </ul>
                </section>
              ))
            )}

          </section>

          {/* Trials cited under this topic (one shared record per trial) */}
          <section aria-labelledby="topic-trials-heading" className="space-y-3">
            <SectionHeading id="topic-trials-heading" title="Trials" count={trialLinks.length}>
              <Link href={newContentHref('trial', topic.id)} className={ACTION_LINK}>
                <PlusIcon className="w-4 h-4" />
                New trial
              </Link>
              <button type="button" onClick={() => setShowLinkTrial(true)} className={ACTION_LINK}>
                <PlusIcon className="w-4 h-4" />
                Link trial
              </button>
            </SectionHeading>
            <div className="p-4 bg-white rounded-lg shadow dark:bg-gray-800">
              {trialLinks.length === 0 ? (
                <p className="text-sm text-gray-500 dark:text-gray-400">No trials linked to {topic.name} yet.</p>
              ) : (
                <ul className="divide-y divide-gray-100 dark:divide-gray-700/60">
                  {trialLinks.map(({ trial, section_id }) => {
                    const section = sections.find((sec) => sec.id === section_id);
                    const replacement = trial.superseded_by ? trialsById.get(trial.superseded_by) : undefined;
                    return (
                      <li
                        key={trial.id}
                        className="flex items-start gap-3 px-2 py-2 -mx-2 rounded-md hover:bg-gray-50 focus-within:bg-gray-50 dark:hover:bg-gray-700/40 dark:focus-within:bg-gray-700/40"
                      >
                        <span className="flex items-center justify-center flex-shrink-0 mt-0.5 rounded-md w-7 h-7 text-primary-700 bg-primary-50 dark:bg-primary-900/60 dark:text-primary-200">
                          <ContentTypeIcon type="trial" decorative />
                        </span>
                        <div className="flex-1 min-w-0">
                          <Link
                            href={`/trials/${trial.id}`}
                            className="font-medium text-gray-900 hover:text-primary-700 focus:outline-none focus-visible:underline dark:text-gray-100 dark:hover:text-primary-300"
                          >
                            {trialLabel(trial)}
                          </Link>
                          {trial.full_name && (
                            <span className="ml-2 text-sm text-gray-600 dark:text-gray-400">{trial.full_name}</span>
                          )}
                          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-0.5 text-xs text-gray-600 dark:text-gray-400">
                            <span>{section ? section.name : 'Unsorted'}</span>
                            {replacement && (
                              <span className="px-1.5 py-0.5 font-medium text-amber-900 bg-amber-100 rounded dark:bg-amber-900/60 dark:text-amber-100">
                                Superseded by {replacement.acronym}
                              </span>
                            )}
                          </p>
                        </div>
                        <MoveToSectionMenu
                          itemLabel={trial.acronym}
                          sections={sections}
                          currentSectionId={section_id}
                          onMove={(sectionId) => handleMoveTrial(trial.id, sectionId)}
                        />
                        <button
                          type="button"
                          onClick={() => handleUnlinkTrial(trial.id)}
                          aria-label={`Remove ${trial.acronym} from ${topic.name}`}
                          title="Remove from this topic"
                          className="p-1.5 text-gray-500 rounded-md hover:bg-gray-100 hover:text-gray-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-gray-100"
                        >
                          &times;
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>

          {/* Articles filed under this topic (their summary notes are listed under Notes) */}
          <section aria-labelledby="topic-articles-heading" className="space-y-3">
            <SectionHeading id="topic-articles-heading" title="Articles" count={articles.length}>
              <Link href={newContentHref('article', topic.id)} className={ACTION_LINK}>
                <PlusIcon className="w-4 h-4" />
                Add article
              </Link>
            </SectionHeading>
            {loading ? null : articles.length === 0 ? (
              <p className="p-4 text-sm text-gray-500 bg-white rounded-lg shadow dark:bg-gray-800 dark:text-gray-400">
                No articles filed under {topic.name} yet.
              </p>
            ) : (
              <ul className="space-y-3">
                {articles.map((a) => (
                  <ArticleRow key={a.id} article={a} />
                ))}
              </ul>
            )}
          </section>

          {/* Flashcards filed under this topic */}
          <section aria-labelledby="topic-flashcards-heading" className="space-y-3">
            <SectionHeading id="topic-flashcards-heading" title="Flashcards" count={flashcards.length}>
              <Link href={newContentHref('flashcard', topic.id)} className={ACTION_LINK}>
                <PlusIcon className="w-4 h-4" />
                New flashcard
              </Link>
            </SectionHeading>
            <div className="p-4 bg-white rounded-lg shadow dark:bg-gray-800">
              {loading ? null : flashcards.length === 0 ? (
                <p className="text-sm text-gray-500 dark:text-gray-400">No flashcards filed under {topic.name} yet.</p>
              ) : (
                <ul className="divide-y divide-gray-100 dark:divide-gray-700/60">
                  {flashcards.map((c) => (
                    <FlashcardRow key={c.id} card={c} deckName={deckNames.get(c.deck_id)} />
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      </div>

      <LinkTrialModal
        isOpen={showLinkTrial}
        onClose={() => setShowLinkTrial(false)}
        topicId={topic.id}
        topicName={topic.name}
        linkedIds={new Set(trialLinks.map((t) => t.trial.id))}
        onLink={async (trial) => {
          await linkTrialToTopic(trial.id, topic.id);
          await load(true);
        }}
        onCreated={() => load(true)}
      />

      <TopicFormModal
        isOpen={showEdit}
        onClose={() => setShowEdit(false)}
        topic={topic}
        onDeleted={() => {
          refreshCounts();
          router.push('/notes');
        }}
      />
      <SectionManagerModal
        isOpen={showSections}
        onClose={() => setShowSections(false)}
        topicId={topic.id}
        topicName={topic.name}
        sections={sections}
        itemCounts={sectionCounts}
        onChanged={() => load(true)}
      />
    </PageContainer>
  );
}
