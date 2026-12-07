// Data access for the Deep Read Reading list (see migrations/add_article_reads.sql).
import { supabase, createNote, type Note } from './client';
import { saveNoteTopics } from './noteTopics';
import type { Annotation, ArticleRead, HighlightColor, HighlightRect, ReadStatus, ReadingProgress } from '@/lib/articles/types';
import { buildSummaryNoteContent } from '@/lib/articles/note';
import { FlashcardService } from '@/services/flashcard';
import type { NoteTopicLinkInput } from './types';

/** Columns for lists: everything but the (large) abstract and full text. */
const BASE_LIST_COLUMNS =
  'id, user_id, pmid, doi, pmcid, title, journal, year, publication_types, study_kind, full_text_source, pdf_path, status, primer, progress, note_id, trial_id, created_at, updated_at';
const LIST_COLUMNS = `${BASE_LIST_COLUMNS}, tags`;

/** article_reads.tags is missing (content_types.sql not applied yet). */
function isMissingTagsColumn(error: { code?: string; message?: string } | null): boolean {
  return !!error && (error.code === '42703' || error.code === 'PGRST204') && /tags/.test(error.message ?? '');
}

/**
 * Runs a list query with the labels column, and again without it on a
 * database where the column doesn't exist yet.
 */
async function listArticles(
  build: (columns: string) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>
): Promise<ArticleRead[]> {
  let { data, error } = await build(LIST_COLUMNS);
  if (error && isMissingTagsColumn(error)) ({ data, error } = await build(BASE_LIST_COLUMNS));
  if (error) throw error;
  return ((data ?? []) as ArticleRead[]).map((a) => ({ ...a, tags: a.tags ?? [] }));
}

/** Newest first. */
export async function getArticleReads(): Promise<ArticleRead[]> {
  return listArticles((columns) =>
    supabase.from('article_reads').select(columns).order('created_at', { ascending: false })
  );
}

/** The given articles, newest first. */
export async function getArticlesByIds(ids: string[]): Promise<ArticleRead[]> {
  if (ids.length === 0) return [];
  return listArticles((columns) =>
    supabase.from('article_reads').select(columns).in('id', ids).order('created_at', { ascending: false })
  );
}

/** Saves the article's labels. */
export async function setArticleTags(id: string, tags: string[]): Promise<void> {
  const { error } = await supabase.from('article_reads').update({ tags }).eq('id', id);
  if (error) throw error;
}

/** Titles of the given articles (for links). */
export async function getArticleTitles(ids: string[]): Promise<Record<string, string>> {
  if (ids.length === 0) return {};
  const { data, error } = await supabase.from('article_reads').select('id, title').in('id', ids);
  if (error) throw error;
  return Object.fromEntries(((data ?? []) as { id: string; title: string }[]).map((a) => [a.id, a.title]));
}

/** Articles whose title or journal contains every word of the query (recent ones when empty). */
export async function searchArticleTitles(query: string, limit = 10): Promise<{ id: string; title: string; journal: string | null; year: number | null }[]> {
  let q = supabase.from('article_reads').select('id, title, journal, year').order('created_at', { ascending: false }).limit(limit);
  for (const word of query.trim().split(/\s+/).filter(Boolean)) {
    // Strip characters PostgREST's or() syntax treats specially
    const w = word.replace(/[,()%*\\]/g, '');
    if (w) q = q.or(`title.ilike.%${w}%,journal.ilike.%${w}%`);
  }
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as { id: string; title: string; journal: string | null; year: number | null }[];
}

export async function getArticleRead(id: string): Promise<ArticleRead | null> {
  const { data, error } = await supabase.from('article_reads').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return (data as ArticleRead) ?? null;
}

export async function setArticleStatus(id: string, status: ReadStatus): Promise<ArticleRead> {
  const { data, error } = await supabase.from('article_reads').update({ status }).eq('id', id).select().single();
  if (error) throw error;
  return data as ArticleRead;
}

/** Removes the article, its annotations and its stored PDF. Saved notes and flashcards stay. */
export async function deleteArticleRead(id: string): Promise<void> {
  const { data: article } = await supabase.from('article_reads').select('pdf_path').eq('id', id).maybeSingle();
  const { error } = await supabase.from('article_reads').delete().eq('id', id);
  if (error) throw error;
  const prefix = 'storage://article-pdfs/';
  if (article?.pdf_path?.startsWith(prefix)) {
    const { error: removeError } = await supabase.storage.from('article-pdfs').remove([article.pdf_path.slice(prefix.length)]);
    if (removeError) console.error('Error removing the PDF:', removeError.message);
  }
}

/** Articles still marked "To read" (the Reading tab's badge). */
export async function countToRead(): Promise<number> {
  const { count, error } = await supabase
    .from('article_reads')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'to_read');
  if (error) throw error;
  return count ?? 0;
}

async function authHeader(): Promise<string> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw new Error('You must be logged in to do this');
  return `Bearer ${session.access_token}`;
}

/** POSTs JSON to a Deep Read route and throws the route's error message on failure. */
async function postJson<T>(url: string, payload: unknown = {}): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: await authHeader() },
    body: JSON.stringify(payload),
  });
  const body = (await response.json().catch(() => ({}))) as T & { error?: string; message?: string };
  if (!response.ok) {
    const message =
      response.status === 429 && body.message ? body.message : body.error || `Something went wrong (error ${response.status}).`;
    throw Object.assign(new Error(message), { status: response.status, body });
  }
  return body;
}

export interface AddArticleResult {
  article: ArticleRead;
  /** The user already had this article; nothing new was created. */
  existing: boolean;
}

/** Adds an article by PMID, DOI, PMC ID or link (POST /api/articles). */
export async function addArticle(source: string): Promise<AddArticleResult> {
  const response = await fetch('/api/articles', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: await authHeader() },
    body: JSON.stringify({ source }),
  });
  const body = (await response.json().catch(() => ({}))) as Partial<AddArticleResult> & { error?: string };
  if (!response.ok || !body.article) {
    throw new Error(body.error || `Couldn't add the article (error ${response.status}).`);
  }
  return { article: body.article, existing: !!body.existing };
}

/** Lets the Reading tab's badge refresh when the list changes on this page. */
export const READING_CHANGED_EVENT = 'wardnotes:reading-changed';

export function notifyReadingChanged() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(READING_CHANGED_EVENT));
}

// ---------------------------------------------------------------------------
// The PDF

export const PDF_BUCKET = 'article-pdfs';
export const MAX_PDF_BYTES = 25 * 1024 * 1024;

/** Looks for a free PDF (Europe PMC / PubMed Central, then Unpaywall) and saves it. No AI, nothing charged. */
export async function findFreePdf(articleId: string): Promise<{ found: boolean; article?: ArticleRead }> {
  return postJson(`/api/articles/${articleId}/free-pdf`);
}

/**
 * Uploads the user's PDF to their private folder, then has the server read it.
 * Throws the server's message for scans and unreadable files (the upload is deleted).
 */
export async function uploadArticlePdf(articleId: string, file: File): Promise<ArticleRead> {
  if (file.type && file.type !== 'application/pdf') throw new Error('Choose a PDF file.');
  if (file.size > MAX_PDF_BYTES) throw new Error('That PDF is larger than 25 MB.');
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('You must be logged in to upload a PDF');
  const { error } = await supabase.storage
    .from(PDF_BUCKET)
    .upload(`${user.id}/${articleId}.pdf`, file, { contentType: 'application/pdf', upsert: true });
  if (error) throw new Error(`Couldn't upload the PDF: ${error.message}`);
  const { article } = await postJson<{ article: ArticleRead }>(`/api/articles/${articleId}/pdf`);
  return article;
}

/**
 * Adds an article from its PDF, for when the user won't look it up or PubMed has no
 * abstract: uploads the file under a new article id, then the server reads it, works
 * out which article it is, writes the primer and saves the user's copy with the PDF.
 */
export async function addArticleFromPdf(file: File): Promise<AddArticleResult> {
  const looksLikePdf = file.type === 'application/pdf' || (!file.type && /\.pdf$/i.test(file.name));
  if (!looksLikePdf) throw new Error('Choose a PDF file.');
  if (file.size > MAX_PDF_BYTES) throw new Error('That PDF is larger than 25 MB.');
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('You must be logged in to upload a PDF');
  const id = crypto.randomUUID();
  const { error } = await supabase.storage
    .from(PDF_BUCKET)
    .upload(`${user.id}/${id}.pdf`, file, { contentType: 'application/pdf', upsert: false });
  if (error) throw new Error(`Couldn't upload the PDF: ${error.message}`);
  const response = await fetch('/api/articles/from-pdf', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: await authHeader() },
    body: JSON.stringify({ id, fileName: file.name }),
  });
  const body = (await response.json().catch(() => ({}))) as Partial<AddArticleResult> & { error?: string };
  if (!response.ok || !body.article) {
    throw new Error(body.error || `Couldn't add the article (error ${response.status}).`);
  }
  return { article: body.article, existing: !!body.existing };
}

/** A short-lived link to the article's PDF, for the reader. */
export async function getPdfUrl(article: Pick<ArticleRead, 'pdf_path'>): Promise<string> {
  const prefix = `storage://${PDF_BUCKET}/`;
  if (!article.pdf_path?.startsWith(prefix)) throw new Error('This article has no PDF yet.');
  const { data, error } = await supabase.storage.from(PDF_BUCKET).createSignedUrl(article.pdf_path.slice(prefix.length), 60 * 60);
  if (error || !data) throw new Error("Couldn't open the PDF. Please try again.");
  return data.signedUrl;
}

// ---------------------------------------------------------------------------
// Highlights and annotations

/** Asks the AI to highlight the article (1 AI-assist credit). Returns the new highlights. */
export async function requestHighlights(articleId: string): Promise<{ article: ArticleRead; annotations: Annotation[] }> {
  return postJson(`/api/articles/${articleId}/highlights`);
}

export async function getAnnotations(articleId: string): Promise<Annotation[]> {
  const { data, error } = await supabase
    .from('article_annotations')
    .select('*')
    .eq('article_read_id', articleId)
    .order('page')
    .order('created_at');
  if (error) throw error;
  return (data ?? []) as Annotation[];
}

export interface NewAnnotation {
  page: number;
  quote: string;
  rects: HighlightRect[];
  kind: 'highlight' | 'note' | 'question';
  color?: HighlightColor | null;
  note?: string | null;
  question?: string | null;
  answer?: string | null;
}

/** The color column is missing (add_annotation_color.sql not applied yet). */
function isMissingColorColumn(error: { code?: string; message?: string } | null): boolean {
  return !!error && (error.code === 'PGRST204' || error.code === '42703') && /color/.test(error.message ?? '');
}

export async function createAnnotation(articleId: string, input: NewAnnotation): Promise<Annotation> {
  const insert = (row: Omit<NewAnnotation, 'color'> & { color?: HighlightColor | null }) =>
    supabase
      .from('article_annotations')
      .insert({ article_read_id: articleId, source: 'user', ...row })
      .select()
      .single();
  let { data, error } = await insert(input);
  if (error && input.color && isMissingColorColumn(error)) {
    // Still save the highlight, in the default colour.
    const { color: _color, ...rest } = input;
    ({ data, error } = await insert(rest));
  }
  if (error) throw error;
  return data as Annotation;
}

export async function updateAnnotation(
  id: string,
  patch: Partial<Pick<Annotation, 'note' | 'question' | 'answer' | 'rects' | 'kind' | 'flashcard_id' | 'quote' | 'color'>>
): Promise<Annotation> {
  const { data, error } = await supabase.from('article_annotations').update(patch).eq('id', id).select().single();
  if (error) throw error;
  return data as Annotation;
}

export async function deleteAnnotation(id: string): Promise<void> {
  const { error } = await supabase.from('article_annotations').delete().eq('id', id);
  if (error) throw error;
}

/**
 * Saves a question as one front/back flashcard in the chosen deck, linked to the
 * article's summary note if it has one, and remembers the card on the annotation.
 */
export async function saveQuestionAsFlashcard(
  annotation: Annotation,
  deckId: string,
  noteId: string | null
): Promise<Annotation> {
  if (!annotation.question?.trim() || !annotation.answer?.trim()) throw new Error('Write a question and an answer first.');
  const card = await FlashcardService.createFlashcard({
    deck_id: deckId,
    note_id: noteId ?? undefined,
    card_type: 'front_back',
    front_content: annotation.question.trim(),
    back_content: annotation.answer.trim(),
  });
  return updateAnnotation(annotation.id, { flashcard_id: card.id });
}

// ---------------------------------------------------------------------------
// The summary note

/**
 * The article's summary note: returns the one already saved (so saving twice never
 * makes two), or creates it from the AI note and the user's annotations.
 */
export async function saveSummaryNote(
  article: ArticleRead,
  annotations: Annotation[],
  topics: NoteTopicLinkInput[] = []
): Promise<{ noteId: string; created: boolean }> {
  if (article.note_id) {
    const { data } = await supabase.from('notes').select('id').eq('id', article.note_id).maybeSingle();
    if (data) {
      if (topics.length) await saveNoteTopics(article.note_id, topics);
      return { noteId: article.note_id, created: false };
    }
  }
  const note: Note = await createNote({
    title: article.title.slice(0, 500),
    content: buildSummaryNoteContent(article, annotations) as unknown as Record<string, unknown>,
    // Article summary notes carry the "article" label (note types became labels)
    tags: ['article'],
  });
  if (topics.length) await saveNoteTopics(note.id, topics);
  const { error } = await supabase.from('article_reads').update({ note_id: note.id }).eq('id', article.id);
  if (error) throw error;
  return { noteId: note.id, created: true };
}

/** Links a trial record to the article (set after the trial form saves). */
export async function setArticleTrial(articleId: string, trialId: string): Promise<void> {
  const { error } = await supabase.from('article_reads').update({ trial_id: trialId }).eq('id', articleId);
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Reading progress

/** Saves where the reader is in the PDF. */
export async function saveReadingProgress(articleId: string, progress: ReadingProgress): Promise<void> {
  const { error } = await supabase.from('article_reads').update({ progress }).eq('id', articleId);
  if (error) throw error;
}

/** Articles being read that have a saved place, most recently read first. */
export async function getContinueReading(limit = 3): Promise<ArticleRead[]> {
  return listArticles((columns) =>
    supabase
      .from('article_reads')
      .select(columns)
      .eq('status', 'reading')
      .not('progress', 'is', null)
      .order('updated_at', { ascending: false })
      .limit(limit)
  );
}
