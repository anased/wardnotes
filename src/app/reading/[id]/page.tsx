'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import useAuth from '@/lib/hooks/useAuth';
import { useQuota } from '@/lib/hooks/useQuota';
import PageContainer from '@/components/layout/PageContainer';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import ConfirmDeleteModal from '@/components/ui/ConfirmDeleteModal';
import PrimerCard from '@/components/articles/PrimerCard';
import ArticleProperties from '@/components/articles/ArticleProperties';
import LinksSection from '@/components/links/LinksSection';
import GetPdfPanel from '@/components/articles/reader/GetPdfPanel';
import AnnotationPanel, { filterAnnotations, type AnnotationFilter } from '@/components/articles/reader/AnnotationPanel';
import SelectionToolbar from '@/components/articles/reader/SelectionToolbar';
import QuestionDialog from '@/components/articles/reader/QuestionDialog';
import NotePanel from '@/components/articles/reader/NotePanel';
import type { PdfReaderHandle, TextSelection } from '@/components/articles/reader/PdfReader';
import { makeProgress, restorePage } from '@/lib/articles/progress';
import { sentenceRepairs } from '@/lib/articles/textMatch';
import {
  createAnnotation,
  deleteAnnotation,
  deleteArticleRead,
  getAnnotations,
  getArticleRead,
  getPdfUrl,
  notifyReadingChanged,
  requestHighlights,
  saveQuestionAsFlashcard,
  saveReadingProgress,
  setArticleStatus,
  updateAnnotation,
} from '@/lib/supabase/articleReads';
import {
  READ_STATUSES,
  READ_STATUS_LABELS,
  STUDY_KIND_LABELS,
  pubmedUrl,
  type Annotation,
  type ArticleRead,
  type HighlightRect,
  type ReadStatus,
  isHighlightColor,
  type HighlightColor,
} from '@/lib/articles/types';

const PdfReader = dynamic(() => import('@/components/articles/reader/PdfReader'), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center h-64">
      <Spinner size="md" color="primary" />
    </div>
  ),
});

const linkClass = 'text-primary-600 hover:text-primary-800 dark:text-primary-400 dark:hover:text-primary-300';
const HIGHLIGHT_COLOR_KEY = 'wardnotes:highlightColor';

/** What the question dialog is for: an existing annotation, or text just selected in the PDF. */
type QuestionTarget = { annotation: Annotation } | { selection: TextSelection };

function ArticlePageContent() {
  const { user, loading: authLoading } = useAuth();
  const { getRemainingUses, refreshQuota } = useQuota();
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const articleId = typeof params.id === 'string' ? params.id : '';
  const alreadyAdded = searchParams?.get('existing') === '1';

  const [article, setArticle] = useState<ArticleRead | null>(null);
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<ReadStatus | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [selection, setSelection] = useState<TextSelection | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [filter, setFilter] = useState<AnnotationFilter>('all');
  const [questionFor, setQuestionFor] = useState<QuestionTarget | null>(null);
  const [editRequest, setEditRequest] = useState<{ id: string; nonce: number } | null>(null);
  const [highlighting, setHighlighting] = useState(false);
  const [highlightColor, setHighlightColor] = useState<HighlightColor>('yellow');
  const [highlightError, setHighlightError] = useState('');
  const readerRef = useRef<PdfReaderHandle>(null);
  const totalPages = useRef(0);
  const progressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!authLoading && !user) router.push('/auth');
  }, [user, authLoading, router]);

  useEffect(() => {
    if (!user || !articleId) return;
    Promise.all([getArticleRead(articleId), getAnnotations(articleId).catch(() => [] as Annotation[])])
      .then(([a, anns]) => {
        // AI highlights from before whole-sentence quoting: widen them once, for free.
        const repairs = sentenceRepairs(anns, a?.pages);
        const fixed = new Map(repairs.map((r) => [r.id, r.quote]));
        setArticle(a);
        setAnnotations(anns.map((x) => (fixed.has(x.id) ? { ...x, quote: fixed.get(x.id)!, rects: [] } : x)));
        for (const r of repairs) {
          updateAnnotation(r.id, { quote: r.quote, rects: [] }).catch((err) => console.error('Error widening a highlight:', err));
        }
      })
      .catch((err) => {
        console.error('Error loading article:', err);
        setError(err?.message || "Couldn't load the article.");
      })
      .finally(() => setLoading(false));
  }, [user, articleId]);

  // A signed link to the PDF whenever the article has one.
  useEffect(() => {
    if (!article?.pdf_path) return;
    getPdfUrl(article)
      .then(setPdfUrl)
      .catch((err) => setError(err.message));
  }, [article?.pdf_path]);  

  const changeStatus = async (status: ReadStatus) => {
    if (!article || saving || status === article.status) return;
    setSaving(status);
    setError(null);
    try {
      setArticle(await setArticleStatus(article.id, status));
      notifyReadingChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't update the status.");
    } finally {
      setSaving(null);
    }
  };

  /** Saves the page a couple of seconds after the reader settles; starting to read marks the article Reading. */
  const handlePageChange = useCallback(
    (page: number) => {
      if (progressTimer.current) clearTimeout(progressTimer.current);
      progressTimer.current = setTimeout(() => {
        if (!totalPages.current) return;
        const progress = makeProgress(page, totalPages.current);
        saveReadingProgress(articleId, progress).catch((err) => console.error('Error saving progress:', err));
        setArticle((a) => {
          if (!a) return a;
          if (a.status === 'to_read' && page > 1) {
            setArticleStatus(a.id, 'reading').then(notifyReadingChanged).catch(() => undefined);
            return { ...a, progress, status: 'reading' };
          }
          return { ...a, progress };
        });
      }, 2000);
    },
    [articleId]
  );

  const handlePlaced = useCallback((id: string, rects: HighlightRect[]) => {
    setAnnotations((list) => list.map((a) => (a.id === id ? { ...a, rects } : a)));
    updateAnnotation(id, { rects }).catch((err) => console.error('Error saving highlight position:', err));
  }, []);

  // Remember the last highlight colour (localStorage isn't available during SSR).
  useEffect(() => {
    const saved = window.localStorage.getItem(HIGHLIGHT_COLOR_KEY);
    if (isHighlightColor(saved)) setHighlightColor(saved);
  }, []);

  const addFromSelection = async (kind: 'highlight' | 'note', color?: HighlightColor) => {
    if (!selection) return;
    const sel = selection;
    setSelection(null);
    window.getSelection()?.removeAllRanges();
    try {
      if (color) {
        setHighlightColor(color);
        window.localStorage.setItem(HIGHLIGHT_COLOR_KEY, color);
      }
      const created = await createAnnotation(articleId, { page: sel.page, quote: sel.quote, rects: sel.rects, kind, ...(color ? { color } : {}) });
      setAnnotations((list) => [...list, created]);
      setActiveId(created.id);
      if (kind === 'note') setEditRequest({ id: created.id, nonce: Date.now() });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the highlight.");
    }
  };

  const saveQuestion = async (question: string, answer: string, deckId: string | null) => {
    if (!questionFor) return;
    let saved: Annotation;
    if ('selection' in questionFor) {
      const sel = questionFor.selection;
      saved = await createAnnotation(articleId, { page: sel.page, quote: sel.quote, rects: sel.rects, kind: 'question', question, answer });
      setAnnotations((list) => [...list, saved]);
    } else {
      const a = questionFor.annotation;
      saved = await updateAnnotation(a.id, { question, answer, ...(a.source === 'user' ? { kind: 'question' as const } : {}) });
      setAnnotations((list) => list.map((x) => (x.id === saved.id ? saved : x)));
    }
    if (deckId && !saved.flashcard_id) {
      const withCard = await saveQuestionAsFlashcard(saved, deckId, article?.note_id ?? null);
      setAnnotations((list) => list.map((x) => (x.id === withCard.id ? withCard : x)));
    }
    setActiveId(saved.id);
  };

  const highlight = async () => {
    setHighlighting(true);
    setHighlightError('');
    try {
      const result = await requestHighlights(articleId);
      setArticle(result.article);
      setAnnotations((list) => [...list.filter((a) => a.source === 'user'), ...result.annotations]);
      setFilter('all');
    } catch (err) {
      setHighlightError(err instanceof Error ? err.message : "Couldn't highlight the article. Please try again.");
    } finally {
      setHighlighting(false);
      refreshQuota().catch(() => undefined);
    }
  };

  // Escape dismisses the selection toolbar (and the drawn selection).
  useEffect(() => {
    if (!selection) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelection(null);
        window.getSelection()?.removeAllRanges();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selection]);

  const visible = useMemo(() => filterAnnotations(annotations, filter), [annotations, filter]);
  const aiCount = annotations.filter((a) => a.source === 'ai').length;
  const remaining = getRemainingUses('note_improvement');

  if (authLoading || loading) {
    return (
      <PageContainer>
        <div className="flex items-center justify-center h-64">
          <Spinner size="md" color="primary" />
        </div>
      </PageContainer>
    );
  }

  if (!article) {
    return (
      <PageContainer title="Article not found">
        <div className="p-4 text-yellow-700 bg-yellow-100 rounded-lg dark:bg-yellow-900 dark:text-yellow-200">
          {error || 'This article could not be found.'}{' '}
          <Link href="/reading" className="underline">
            Back to Reading
          </Link>
        </div>
      </PageContainer>
    );
  }

  const source = [article.journal, article.year].filter(Boolean).join(' · ');

  return (
    <PageContainer>
      <div className="space-y-6 max-w-7xl">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <nav aria-label="Breadcrumb" className="mb-2 text-sm text-gray-500 dark:text-gray-400">
              <Link href="/reading" className="hover:text-primary-700 hover:underline dark:hover:text-primary-300">
                Reading
              </Link>
              <span aria-hidden="true" className="mx-1.5 text-gray-400 dark:text-gray-500">
                ›
              </span>
              <span aria-current="page" className="text-gray-700 dark:text-gray-300">
                {READ_STATUS_LABELS[article.status]}
              </span>
            </nav>
            <h1 className="text-2xl font-bold break-words">{article.title}</h1>
            <p className="mt-1 text-gray-600 dark:text-gray-400">
              {STUDY_KIND_LABELS[article.study_kind]}
              {source && ` · ${source}`}
            </p>
            <p className="flex flex-wrap mt-2 text-sm gap-x-4 gap-y-1">
              {article.pmid && (
                <a href={pubmedUrl(article.pmid)} target="_blank" rel="noopener noreferrer" className={linkClass}>
                  PubMed
                </a>
              )}
              {article.doi && (
                <a href={`https://doi.org/${article.doi}`} target="_blank" rel="noopener noreferrer" className={linkClass}>
                  Journal (DOI)
                </a>
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Status">
            {READ_STATUSES.map((s) => (
              <Button
                key={s}
                variant={s === article.status ? 'primary' : 'outline'}
                aria-pressed={s === article.status}
                isLoading={saving === s}
                disabled={!!saving}
                onClick={() => changeStatus(s)}
                className="!px-3 !py-1.5 text-sm"
              >
                {READ_STATUS_LABELS[s]}
              </Button>
            ))}
          </div>
        </div>

        {alreadyAdded && (
          <p role="status" className="px-3 py-2 text-sm rounded-lg text-primary-900 bg-primary-50 dark:bg-primary-900/40 dark:text-primary-100">
            This article was already in your Reading list.
          </p>
        )}
        {error && (
          <p role="alert" className="px-3 py-2 text-sm text-red-700 bg-red-50 rounded-lg dark:bg-red-900/30 dark:text-red-300">
            {error}
          </p>
        )}

        <ArticleProperties article={article} onTagsChange={(tags) => setArticle((a) => (a ? { ...a, tags } : a))} />

        {article.primer && <PrimerCard primer={article.primer} />}

        {!article.pdf_path ? (
          <GetPdfPanel article={article} onReady={setArticle} />
        ) : (
          <>
            <div className="flex flex-col gap-3 p-4 bg-white rounded-lg shadow sm:flex-row sm:items-center sm:justify-between dark:bg-gray-800">
              {aiCount > 0 ? (
                <p className="text-sm text-gray-700 dark:text-gray-300">
                  {aiCount} AI highlights.{' '}
                  <button
                    type="button"
                    onClick={() => setFilter(filter === 'must' ? 'all' : 'must')}
                    className={`font-medium ${linkClass}`}
                    aria-pressed={filter === 'must'}
                  >
                    {filter === 'must' ? 'Show all highlights' : 'Short on time? Show must-reads only'}
                  </button>
                </p>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <Button onClick={highlight} isLoading={highlighting} disabled={remaining === 0}>
                    {highlighting ? 'Reading the article…' : 'Highlight with AI'}
                  </Button>
                  <span className="text-sm text-gray-500 dark:text-gray-400">
                    {highlighting
                      ? 'This takes about a minute. You can start reading.'
                      : remaining === 0
                        ? "You've used this month's AI-assist credits."
                        : `Marks what matters and adds notes and a summary. Uses 1 AI-assist credit${remaining === null ? '' : ` (${remaining} left this month)`}.`}
                  </span>
                </div>
              )}
              <GetPdfPanel article={article} onReady={(a) => setArticle(a)} compact />
            </div>
            {highlightError && (
              <p role="alert" className="text-sm text-red-700 dark:text-red-400">
                {highlightError}
              </p>
            )}

            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px] items-start">
              <div className="min-w-0">
                {pdfUrl ? (
                  <PdfReader
                    ref={readerRef}
                    url={pdfUrl}
                    annotations={visible}
                    activeId={activeId}
                    initialPage={restorePage(article.progress, article.progress?.totalPages ?? 1)}
                    onLoad={(n) => {
                      totalPages.current = n;
                    }}
                    onPageChange={handlePageChange}
                    onSelection={setSelection}
                    onPlaced={handlePlaced}
                    onAnnotationClick={setActiveId}
                    pending={selection}
                  />
                ) : (
                  <div className="flex items-center justify-center h-64">
                    <Spinner size="md" color="primary" />
                  </div>
                )}
              </div>
              <div className="lg:sticky lg:top-20 lg:h-[calc(100vh-6rem)]">
                <AnnotationPanel
                  annotations={annotations}
                  filter={filter}
                  onFilterChange={setFilter}
                  activeId={activeId}
                  editRequest={editRequest}
                  onSelect={(a) => {
                    setActiveId(a.id);
                    readerRef.current?.scrollToAnnotation(a);
                  }}
                  onEditNote={async (a, note) => {
                    const saved = await updateAnnotation(a.id, { note: note || null });
                    setAnnotations((list) => list.map((x) => (x.id === saved.id ? saved : x)));
                  }}
                  onRecolor={async (a, color) => {
                    const saved = await updateAnnotation(a.id, { color });
                    setAnnotations((list) => list.map((x) => (x.id === saved.id ? saved : x)));
                  }}
                  onMakeQuestion={(a) => setQuestionFor({ annotation: a })}
                  onDelete={async (a) => {
                    await deleteAnnotation(a.id);
                    setAnnotations((list) => list.filter((x) => x.id !== a.id));
                  }}
                />
              </div>
            </div>

            <NotePanel article={article} annotations={annotations} onChange={(patch) => setArticle((a) => (a ? { ...a, ...patch } : a))} />
          </>
        )}

        {/* Notes, trials and other articles this article supports, cites, ... (and links to it) */}
        <LinksSection self={{ type: 'article', id: article.id }} selfLabel="This article" />

        <div>
          <button type="button" onClick={() => setDeleting(true)} className="text-sm text-red-700 hover:underline dark:text-red-400">
            Remove from Reading
          </button>
        </div>
      </div>

      {selection && (
        <SelectionToolbar
          selection={selection}
          color={highlightColor}
          onHighlight={(color) => addFromSelection('highlight', color)}
          onNote={() => addFromSelection('note')}
          onQuestion={() => {
            setQuestionFor({ selection });
            setSelection(null);
          }}
        />
      )}

      <QuestionDialog
        isOpen={!!questionFor}
        onClose={() => setQuestionFor(null)}
        quote={questionFor ? ('selection' in questionFor ? questionFor.selection.quote : questionFor.annotation.quote) : ''}
        initialQuestion={questionFor && 'annotation' in questionFor ? questionFor.annotation.question : null}
        initialAnswer={questionFor && 'annotation' in questionFor ? questionFor.annotation.answer : null}
        alreadyCard={!!(questionFor && 'annotation' in questionFor && questionFor.annotation.flashcard_id)}
        onSave={saveQuestion}
      />

      <ConfirmDeleteModal
        isOpen={deleting}
        onClose={() => setDeleting(false)}
        title="Remove article?"
        onConfirm={async () => {
          await deleteArticleRead(article.id);
          notifyReadingChanged();
          router.push('/reading');
        }}
      >
        &ldquo;{article.title}&rdquo;, its PDF highlights and your annotations will be removed from your Reading list. Saved notes and
        flashcards stay.
      </ConfirmDeleteModal>
    </PageContainer>
  );
}

// useSearchParams needs a Suspense boundary so the page can still be prerendered.
export default function ArticlePage() {
  return (
    <Suspense fallback={null}>
      <ArticlePageContent />
    </Suspense>
  );
}
