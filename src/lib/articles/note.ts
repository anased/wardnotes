// src/lib/articles/note.ts
// The end-of-article note: the AI's summary plus the reader's own highlights, notes
// and questions, as WardNotes note content (TipTap JSON). Pure; client-safe.
import { HIGHLIGHT_KIND_LABELS, STUDY_KIND_LABELS, pubmedUrl, type Annotation, type ArticleRead, type HighlightKind } from './types';

type TextNode = { type: 'text'; text: string; marks?: { type: string; attrs?: Record<string, string> }[] };
type Node = { type: string; attrs?: Record<string, unknown>; content?: (Node | TextNode)[] };

const text = (t: string, marks?: TextNode['marks']): TextNode => (marks ? { type: 'text', text: t, marks } : { type: 'text', text: t });
const bold = (t: string) => text(t, [{ type: 'bold' }]);
const italic = (t: string) => text(t, [{ type: 'italic' }]);
const link = (t: string, href: string) => text(t, [{ type: 'link', attrs: { href, target: '_blank' } }]);
const paragraph = (...content: TextNode[]): Node => ({ type: 'paragraph', content });
const heading = (t: string): Node => ({ type: 'heading', attrs: { level: 2 }, content: [text(t)] });
const bullets = (items: TextNode[][]): Node => ({
  type: 'bulletList',
  content: items.map((content) => ({ type: 'listItem', content: [paragraph(...content)] })),
});

/** The reader's own annotations, in page order (AI highlights are summarised by the AI note). */
export function userAnnotations(annotations: Annotation[]): Annotation[] {
  return annotations.filter((a) => a.source === 'user').sort((a, b) => a.page - b.page || a.created_at.localeCompare(b.created_at));
}

/** AI highlights the reader turned into questions or added a note to count as theirs too. */
export function annotationsForNote(annotations: Annotation[]): Annotation[] {
  return annotations
    .filter((a) => a.source === 'user' || !!a.question)
    .sort((a, b) => a.page - b.page || a.created_at.localeCompare(b.created_at));
}

export function buildSummaryNoteContent(article: ArticleRead, annotations: Annotation[]): Node {
  const content: Node[] = [];
  const source = [STUDY_KIND_LABELS[article.study_kind], article.journal, article.year].filter(Boolean).join(' · ');
  content.push(paragraph(text(source)));

  const note = article.reader_note;
  if (note) {
    content.push(heading('Summary'), paragraph(text(note.summary)));
    if (note.keyPoints.length) content.push(heading('Key points'), bullets(note.keyPoints.map((p) => [text(p)])));
    if (note.mainCaveat) content.push(paragraph(bold('Main caveat: '), text(note.mainCaveat)));
    if (note.practiceImplication) content.push(paragraph(bold('Practice implication: '), text(note.practiceImplication)));
  } else if (article.primer) {
    content.push(heading('Bottom line'), paragraph(text(article.primer.bottomLine)));
  }

  const mine = annotationsForNote(annotations);
  const highlights = mine.filter((a) => !a.question);
  const questions = mine.filter((a) => a.question);
  if (highlights.length) {
    content.push(
      heading('My highlights'),
      bullets(
        highlights.map((a) => {
          const parts: TextNode[] = [italic(`“${a.quote}”`), text(` (p. ${a.page})`)];
          if (a.note) parts.push(text(` — ${a.note}`));
          return parts;
        })
      )
    );
  }
  if (questions.length) {
    content.push(heading('Questions'));
    for (const a of questions) {
      content.push(paragraph(bold('Q. '), text(a.question!)));
      if (a.answer) content.push(paragraph(bold('A. '), text(a.answer)));
    }
  }

  const links: TextNode[] = [bold('Source: ')];
  if (article.pmid) links.push(link(`PubMed ${article.pmid}`, pubmedUrl(article.pmid)));
  if (article.doi) {
    if (article.pmid) links.push(text(' · '));
    links.push(link(`doi:${article.doi}`, `https://doi.org/${article.doi}`));
  }
  if (links.length > 1) content.push(paragraph(...links));
  return { type: 'doc', content };
}

/** Label for an annotation's kind in lists. */
export function annotationLabel(a: Pick<Annotation, 'source' | 'kind'>): string {
  if (a.source === 'ai') return HIGHLIGHT_KIND_LABELS[a.kind as HighlightKind] ?? 'Highlight';
  return a.kind === 'question' ? 'My question' : a.kind === 'note' ? 'My note' : 'My highlight';
}
