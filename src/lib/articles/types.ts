// src/lib/articles/types.ts
// Deep Read records (see migrations/add_article_reads.sql). Client-safe.

export const STUDY_KINDS = ['rct', 'trial', 'meta_analysis', 'cohort', 'review', 'guideline', 'case', 'other'] as const;
export type StudyKind = (typeof STUDY_KINDS)[number];

export const STUDY_KIND_LABELS: Record<StudyKind, string> = {
  rct: 'RCT',
  trial: 'Clinical trial',
  meta_analysis: 'Meta-analysis',
  cohort: 'Observational',
  review: 'Review',
  guideline: 'Guideline',
  case: 'Case report',
  other: 'Article',
};

export const READ_STATUSES = ['to_read', 'reading', 'done', 'skipped'] as const;
export type ReadStatus = (typeof READ_STATUSES)[number];

export const READ_STATUS_LABELS: Record<ReadStatus, string> = {
  to_read: 'To read',
  reading: 'Reading',
  done: 'Done',
  skipped: 'Skipped',
};

export type FullTextSource = 'none' | 'pmc' | 'unpaywall' | 'pdf';

export const VERDICTS = ['read', 'skim', 'skip'] as const;
export type Verdict = (typeof VERDICTS)[number];

export interface Primer {
  /** The question the paper sets out to answer. */
  question: string;
  /** What it found, in one or two sentences. */
  bottomLine: string;
  verdict: Verdict;
  /** One short sentence on why. */
  verdictReason: string;
  /** Minutes the recommended approach takes (0 for skip). */
  minutes: number;
  /** Built from the abstract only (always true until full text arrives in phase 2). */
  abstractOnly: boolean;
  /** Sentences removed because they held a number not found in the source. */
  droppedSentences: number;
  /** Model that wrote it. */
  model: string;
  createdAt: string;
}

/** The PubMed facts every user's copy of an article shares. */
export interface ArticleMetadata {
  pmid: string;
  doi: string | null;
  pmcid: string | null;
  title: string;
  journal: string | null;
  year: number | null;
  abstract: string;
  publicationTypes: string[];
}

export interface ArticleRead {
  id: string;
  user_id: string;
  pmid: string | null;
  doi: string | null;
  pmcid: string | null;
  title: string;
  journal: string | null;
  year: number | null;
  abstract: string | null;
  publication_types: string[];
  study_kind: StudyKind;
  full_text_source: FullTextSource;
  pdf_path: string | null;
  status: ReadStatus;
  /** Labels. Missing before content_types.sql is applied. */
  tags?: string[];
  primer: Primer | null;
  /** Text of each PDF page, for the AI and for matching highlights. Not loaded in lists. */
  pages?: string[] | null;
  /** The AI's end-of-article note, written with the highlights. */
  reader_note?: ReaderNote | null;
  /** When the AI highlights were made, and by which model. */
  highlights_at?: string | null;
  highlights_model?: string | null;
  progress: ReadingProgress | null;
  note_id: string | null;
  trial_id: string | null;
  created_at: string;
  updated_at: string;
}

// ---------------------------------------------------------------------------
// Reader: highlights, annotations and the end-of-article note

export const HIGHLIGHT_KINDS = ['core_idea', 'key_result', 'practice_point', 'caveat', 'definition', 'method'] as const;
export type HighlightKind = (typeof HIGHLIGHT_KINDS)[number];

export const HIGHLIGHT_KIND_LABELS: Record<HighlightKind, string> = {
  core_idea: 'Core idea',
  key_result: 'Key result',
  practice_point: 'Practice point',
  caveat: 'Caveat',
  definition: 'Definition',
  method: 'Method',
};

/** What a user annotation is, or the kind of an AI highlight. */
export type AnnotationKind = HighlightKind | 'highlight' | 'note' | 'question';

export type Importance = 'must' | 'useful';

/** Colours the user can pick for their own highlights. */
export const HIGHLIGHT_COLORS = ['yellow', 'green', 'blue', 'pink', 'purple'] as const;
export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number];

export function isHighlightColor(value: unknown): value is HighlightColor {
  return typeof value === 'string' && (HIGHLIGHT_COLORS as readonly string[]).includes(value);
}

/** A highlight's box on its page, as fractions of the page size (so it survives zooming). */
export interface HighlightRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A row of article_annotations: an AI highlight or something the user marked. */
export interface Annotation {
  id: string;
  article_read_id: string;
  user_id: string;
  source: 'ai' | 'user';
  kind: AnnotationKind;
  importance: Importance | null;
  /** 1-based page number. */
  page: number;
  /** The exact text highlighted. */
  quote: string;
  /** Boxes on the page; empty for AI highlights until placed in the reader. */
  rects: HighlightRect[];
  /** Colour the user picked; null uses the kind's colour (always null for AI highlights). */
  color?: HighlightColor | null;
  note: string | null;
  question: string | null;
  answer: string | null;
  flashcard_id: string | null;
  created_at: string;
  updated_at: string;
}

/** The AI's note at the end of the article. */
export interface ReaderNote {
  summary: string;
  keyPoints: string[];
  mainCaveat: string;
  practiceImplication: string;
  /** Sentences removed because a number didn't match the article. */
  removed: number;
}

/** Where the reader is in the PDF, saved so they can pick up later. */
export interface ReadingProgress {
  /** 1-based page the reader was on. */
  page: number;
  totalPages: number;
  updatedAt: string;
}

export function pubmedUrl(pmid: string): string {
  return `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`;
}
