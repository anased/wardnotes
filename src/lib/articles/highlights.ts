// src/lib/articles/highlights.ts
// Deep Read reader: the AI reads the article's PDF text once and returns
//   - highlights: exact quotes worth the reader's attention, each with a kind, an
//     importance ("must" = the 10-minute read), a short note and sometimes a question;
//   - the end-of-article note: summary, key points, main caveat, practice implication.
// Server-side only.
//
// [trust] A highlight is kept only if its quote is found word for word on a page of the
// PDF (it would have nowhere to be drawn otherwise). Numbers in notes, questions and
// answers must appear in the article; sentences with others are removed.
import { z } from 'zod/v4';
import { getTaskModel, type TaskModelConfig } from '@/lib/ai/models';
import { generateStructured } from '@/lib/ai/providers';
import type { AiCallRecord } from '@/lib/ai/usage';
import { dropUngroundedSentences, sourceNumberSet, ungroundedNumbers } from './grounding';
import { expandToSentences, findQuotePage, looseText, wordCount } from './textMatch';
import { HIGHLIGHT_KINDS, STUDY_KIND_LABELS, type HighlightKind, type Importance, type ReaderNote, type StudyKind } from './types';

export class HighlightsError extends Error {
  status = 502;
  constructor(message: string) {
    super(message);
    this.name = 'HighlightsError';
  }
}

export const HighlightsSchema = z.object({
  highlights: z.array(
    z.object({
      page: z.number().int().describe('Page number the quote is on, as given in the <page n="…"> tags'),
      quote: z
        .string()
        .describe('The passage to highlight, copied exactly from that page: one or two complete sentences, from the first word of the sentence to its final full stop (or one table row)'),
      kind: z.enum(HIGHLIGHT_KINDS),
      importance: z.enum(['must', 'useful']).describe('must: part of the 10-minute read; useful: worth reading with more time'),
      note: z.string().describe('Why it matters or what it means clinically, in plain words, at most 30 words'),
      question: z.string().nullable().describe('A retrieval question this passage answers, or null'),
      answer: z.string().nullable().describe('The answer to the question in 1 to 2 sentences, or null'),
    })
  ),
  note: z.object({
    summary: z.string().describe('2 to 3 sentences: the question or scope, the design, and the bottom line'),
    key_points: z.array(z.string()).describe('3 to 5 practical takeaways a clinician would act on'),
    main_caveat: z.string().describe('The limitation that matters most, one sentence'),
    practice_implication: z.string().describe('Who this changes practice for, and how, one sentence'),
  }),
});
export type HighlightsOutput = z.infer<typeof HighlightsSchema>;

/** What to look for, by study type (the frames the article-deep-read skill uses). */
const FOCUS: Record<StudyKind, string> = {
  rct: 'For a randomised trial: the question and why it was asked, the design (blinding, superiority or noninferiority and its margin), who was enrolled, the intervention and comparator, the primary outcome and its result with the effect size and confidence interval, key secondary and safety results, the limitations that matter, and what it means for practice.',
  trial: 'For a non-randomised trial: the question, who was enrolled and how, the intervention, the primary outcome and its result, safety, why the design limits the conclusions (no control group, selection), and what it means for practice.',
  meta_analysis: 'For a meta-analysis or systematic review: the question, which studies were included, the main pooled estimate, heterogeneity, the certainty of the evidence, and what it means for practice.',
  cohort: 'For an observational study: the design, the exposure and comparison, the confounders adjusted for, the main effect estimate, why association may not mean causation here, and what it means for practice.',
  review: 'For a review: the 3 to 5 core ideas the topic is organised around, the practical management advice (with any recommendation class or level of evidence given), what is new, and common misconceptions the authors correct. Passages the authors flag as key points are strong candidates.',
  guideline: 'For a guideline: the key recommendations with their class and level of evidence, what changed from earlier guidance, and the evidence gaps the authors name.',
  case: 'For a case report: the presentation, the key finding, the diagnosis and management, and the teaching point.',
  other: 'Pick the passages that carry the paper\'s main message, its evidence, and its practical implications.',
};

export function systemPrompt(kind: StudyKind): string {
  return `You help busy clinicians read a journal article well in limited time. They will read the PDF themselves; you mark what deserves their attention, like an expert colleague with a highlighter.

From the article text (given page by page), return:

1. highlights: about 15 to 25 passages to highlight, spread across the article in reading order.
   - quote: copy the passage exactly as it appears on that page: one or two complete sentences, starting at the first word of the sentence and ending at its final full stop. Never start or stop mid-sentence; if only part of a sentence matters, still quote the whole sentence and say in the note which part matters. (A single table row is fine for a key number.) The quote is matched character for character against the PDF; a quote that doesn't match is discarded. Never quote headings, figure or table labels, author lists, affiliations, references or page furniture.
   - kind: core_idea, key_result, practice_point (what to do or not do), caveat (a limitation or trap), definition, or method.
   - importance: "must" for the 6 to 10 passages that alone give a 10-minute read of the paper's message; "useful" for the rest.
   - note: why it matters or what it means at the bedside, in plain words (at most 30 words). Add insight; don't restate the quote.
   - question and answer: for about 5 to 8 of the most teachable passages, a question that tests understanding or application (not trivia such as "what percentage…"), with a 1 to 2 sentence answer. Otherwise null.
   ${FOCUS[kind]}
   Prefer what would change what a clinician does over incidental statistics.

2. note: a short note the reader can save: a 2 to 3 sentence summary, 3 to 5 practical key points, the main caveat, and the practice implication.

Rules:
- Use only the article. Every number you write in notes, answers and the note must appear in the article exactly; don't calculate new ones.
- Plain text only: no Markdown.`;
}

/** Drops the reference list (and anything after it) from the last pages: it adds cost and no highlights. */
export function trimReferences(pages: string[]): string[] {
  const from = Math.floor(pages.length / 2);
  for (let i = from; i < pages.length; i++) {
    const m = pages[i].match(/(^|\n)\s*(references|bibliography)\s*(\n|$)/i);
    if (m && m.index !== undefined) {
      return [...pages.slice(0, i), pages[i].slice(0, m.index)].map((p) => p.trim());
    }
  }
  return pages;
}

export function buildUserPrompt(article: { title: string; journal: string | null; year: number | null; studyKind: StudyKind }, pages: string[]): string {
  const header = [
    `Title: ${article.title}`,
    article.journal ? `Journal: ${article.journal}` : null,
    article.year ? `Year: ${article.year}` : null,
    `Study type: ${STUDY_KIND_LABELS[article.studyKind]}`,
  ]
    .filter(Boolean)
    .join('\n');
  const body = pages.map((text, i) => `<page n="${i + 1}">\n${text}\n</page>`).join('\n');
  return `${header}\n\n${body}`;
}

export interface CheckedHighlight {
  page: number;
  quote: string;
  kind: HighlightKind;
  importance: Importance;
  note: string | null;
  question: string | null;
  answer: string | null;
}

/** Keeps highlights whose quotes are on a page, fixes their page, drops duplicates and ungrounded numbers. */
export function checkHighlights(output: HighlightsOutput, pages: string[]): { highlights: CheckedHighlight[]; note: ReaderNote; removed: number } {
  const allowed = sourceNumberSet(pages.join('\n'));
  let removed = 0;
  const clean = (t: string | null) => {
    if (!t) return null;
    const r = dropUngroundedSentences(t.trim(), allowed);
    removed += r.dropped;
    return r.text || null;
  };

  const seen = new Set<string>();
  const highlights: CheckedHighlight[] = [];
  for (const h of output.highlights) {
    const page = wordCount(h.quote) >= 4 ? findQuotePage(h.quote.trim(), pages, h.page) : null;
    // Whole sentences only: a quote that starts or stops mid-sentence is widened.
    const quote = page ? expandToSentences(h.quote.trim(), pages[page - 1]) : h.quote.trim();
    const key = looseText(quote);
    if (!page || seen.has(key)) {
      removed++;
      continue;
    }
    seen.add(key);
    const questionOk = !!h.question?.trim() && ungroundedNumbers(h.question, allowed).length === 0;
    const answer = questionOk ? clean(h.answer) : null;
    highlights.push({
      page,
      quote,
      kind: h.kind,
      importance: h.importance,
      note: clean(h.note),
      question: questionOk && answer ? h.question!.trim() : null,
      answer: questionOk && answer ? answer : null,
    });
  }
  highlights.sort((a, b) => a.page - b.page);

  const note: ReaderNote = {
    summary: clean(output.note.summary) ?? '',
    keyPoints: output.note.key_points.map((p) => clean(p)).filter((p): p is string => !!p),
    mainCaveat: clean(output.note.main_caveat) ?? '',
    practiceImplication: clean(output.note.practice_implication) ?? '',
    removed: 0,
  };
  note.removed = removed;
  return { highlights, note, removed };
}

const MIN_HIGHLIGHTS = 5;

/**
 * Highlights an article. Retries once if too few quotes match the PDF. Every model
 * call is appended to `calls`, also when this throws.
 */
export async function highlightArticle(
  article: { title: string; journal: string | null; year: number | null; studyKind: StudyKind },
  allPages: string[],
  calls: AiCallRecord[] = [],
  config: TaskModelConfig = getTaskModel('articleHighlights')
): Promise<{ highlights: CheckedHighlight[]; note: ReaderNote; model: string }> {
  const { fallback, ...primary } = config;
  const pages = trimReferences(allPages);
  const user = buildUserPrompt(article, pages);
  const system = systemPrompt(article.studyKind);

  let best: { highlights: CheckedHighlight[]; note: ReaderNote; model: string } | null = null;
  const choices = [primary, primary, ...(fallback ? [fallback] : [])];
  for (const choice of choices) {
    const result = await generateStructured({ task: 'articleHighlights', choice, system, user, schema: HighlightsSchema, schemaName: 'article_highlights' });
    if (!result.ok) {
      calls.push(result.record);
      if (result.failure === 'refusal' && !fallback) break;
      continue;
    }
    const checked = { ...checkHighlights(result.data, allPages), model: result.record.model };
    const enough = checked.highlights.length >= MIN_HIGHLIGHTS;
    calls.push(enough ? result.record : { ...result.record, success: false, error: `only ${checked.highlights.length} quotes matched the PDF` });
    if (!best || checked.highlights.length > best.highlights.length) best = checked;
    if (enough) break;
  }
  if (!best || best.highlights.length === 0) {
    throw new HighlightsError("Couldn't find passages to highlight in this PDF. Please try again.");
  }
  return best;
}
