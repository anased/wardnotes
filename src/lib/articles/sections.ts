// src/lib/articles/sections.ts
// Split an article's full text into sections with stable IDs, from PubMed Central
// JATS XML or from text extracted from a PDF. Pure; no fetching.
//
// IDs: "abstract", then body sections s1, s2, … (nested: s2.1, s2.2), PMC tables
// t1, t2, …; PDFs without recognisable headings fall back to pages p1, p2, ….
// The guide, its excerpts and the reader's progress refer to these IDs.
import { decodeEntities } from '@/lib/trials/pubmed';

export interface ArticleSection {
  id: string;
  heading: string;
  text: string;
}

/** Full text kept per article; longer articles are cut (references are dropped first anyway). */
export const MAX_FULL_TEXT_CHARS = 150_000;

// ---------------------------------------------------------------------------
// PubMed Central (JATS XML)

function clean(line: string): string {
  return decodeEntities(line.replace(/<[^>]+>/g, ''))
    .replace(/[\s ]+/g, ' ')
    .trim();
}

/** Readable text of a JATS fragment: one line per paragraph, table row or caption. */
function jatsText(fragment: string): string {
  const withBreaks = fragment
    // Citation markers ("[12]") would add numbers the article never states as data.
    .replace(/<xref\b[^>]*ref-type="(?:bibr|fn|table-fn)"[^>]*>[\s\S]*?<\/xref>/g, '')
    .replace(/<(?:supplementary-material|ref-list|fn-group|table-wrap-foot)\b[\s\S]*?<\/(?:supplementary-material|ref-list|fn-group|table-wrap-foot)>/g, '')
    .replace(/<\/(?:th|td)>/g, ' | ')
    .replace(/<\/(?:p|tr|title|label|caption|list-item|disp-quote)>/g, '\n');
  return withBreaks
    .split('\n')
    .map((l) => clean(l).replace(/\s*\|\s*$/, '').replace(/^\|\s*/, ''))
    .filter(Boolean)
    .join('\n');
}

interface SecNode {
  start: number; // index after the opening tag
  end: number; // index of the closing tag
  children: SecNode[];
}

/** Top-level <sec> elements (with nested children) of a fragment. */
function secTree(xml: string): SecNode[] {
  const roots: SecNode[] = [];
  const stack: SecNode[] = [];
  for (const m of xml.matchAll(/<sec\b[^>]*>|<\/sec>/g)) {
    if (m[0].startsWith('</')) {
      const node = stack.pop();
      if (node) node.end = m.index!;
    } else {
      const node: SecNode = { start: m.index! + m[0].length, end: xml.length, children: [] };
      (stack.length ? stack[stack.length - 1].children : roots).push(node);
      stack.push(node);
    }
  }
  return roots;
}

/** A section's own content: its text with nested sections cut out. */
function ownContent(xml: string, node: SecNode): string {
  let out = '';
  let pos = node.start;
  for (const child of node.children) {
    out += xml.slice(pos, child.start);
    pos = child.end;
  }
  return out + xml.slice(pos, node.end);
}

function pushSections(xml: string, nodes: SecNode[], prefix: string, out: ArticleSection[]) {
  nodes.forEach((node, i) => {
    const id = `${prefix}${i + 1}`;
    const own = ownContent(xml, node);
    const titleXml = own.match(/<title>([\s\S]*?)<\/title>/)?.[1];
    const heading = titleXml ? clean(titleXml) : '';
    if (/^supplementary/i.test(heading)) return;
    const text = jatsText(titleXml ? own.replace(/<title>[\s\S]*?<\/title>/, '') : own);
    if (text) out.push({ id, heading: heading || 'Section', text });
    pushSections(xml, node.children, `${id}.`, out);
  });
}

/**
 * Sections of a PMC article: abstract, body sections, then tables printed at the end
 * (<floats-group>). Returns [] when PMC withholds the body (publisher restriction).
 */
export function parseJatsSections(xml: string): ArticleSection[] {
  const sections: ArticleSection[] = [];

  const abstractXml = xml.match(/<abstract(?![^>]*abstract-type="(?:graphical|teaser|toc)")[^>]*>([\s\S]*?)<\/abstract>/)?.[1];
  if (abstractXml) {
    const text = jatsText(abstractXml.replace(/<title>[\s\S]*?<\/title>/g, (t) => `${t.replace(/<\/?title>/g, '')}: `));
    if (text) sections.push({ id: 'abstract', heading: 'Abstract', text });
  }

  const body = xml.match(/<body>([\s\S]*?)<\/body>/)?.[1];
  if (!body) return [];
  const tree = secTree(body);
  // Paragraphs before the first <sec> (some articles have no sections at all).
  const firstSec = body.search(/<sec\b/);
  const lead = jatsText(firstSec === -1 ? body : body.slice(0, firstSec));
  if (lead) sections.push({ id: 's0', heading: tree.length ? 'Introduction' : 'Text', text: lead });
  pushSections(body, tree, 's', sections);

  const floats = xml.match(/<floats-group>([\s\S]*?)<\/floats-group>/)?.[1] ?? '';
  let t = 0;
  for (const m of floats.matchAll(/<table-wrap\b[^>]*>([\s\S]*?)<\/table-wrap>/g)) {
    const label = clean(m[1].match(/<label>([\s\S]*?)<\/label>/)?.[1] ?? '');
    const caption = clean(m[1].match(/<caption>([\s\S]*?)<\/caption>/)?.[1] ?? '');
    const text = jatsText(m[1].replace(/<label>[\s\S]*?<\/label>/, ''));
    if (text) sections.push({ id: `t${++t}`, heading: [label, caption].filter(Boolean).join(' ') || 'Table', text });
  }

  const hasBody = sections.some((s) => s.id !== 'abstract');
  return hasBody ? capSections(sections) : [];
}

// ---------------------------------------------------------------------------
// PDF text

/** Headings research papers commonly use, matched on a line of their own. */
const KNOWN_HEADING_RE =
  /^(?:\d{1,2}(?:\.\d{1,2})*\.?\s+)?(abstract|summary|background|introduction|methods?|materials and methods|patients and methods|study design|results|findings|discussion|comment|conclusions?|interpretation|limitations|strengths and limitations|research in context|references|bibliography|acknowledg(?:e)?ments?|funding|disclosures?|conflicts? of interest|supplementary (?:material|appendix)|useful (?:websites|resources))\s*:?$/i;
/** End matter whose text is dropped. */
const SKIP_HEADING_RE = /^(acknowledg|funding|disclosure|conflicts? of interest|supplementary)/i;
/** End matter after which nothing more is kept. */
const STOP_HEADING_RE = /^(references|bibliography|useful (?:websites|resources))$/i;
/**
 * End-matter headings only count in the back half of the text. Earlier, a line like
 * "DISCLOSURE:" is a sidebar label (journals print disclosures beside page 1), and
 * treating it as a heading would drop the whole article body.
 */
const END_MATTER_FROM = 0.5;

/** Sidebar and float labels: dropped, never headings. */
const LABEL_LINE_RE = /^(key points?|continued on page \d+)$/i;
/** All-caps lines that label figures, tables, cases or boxes rather than sections. */
const NOT_A_HEADING_RE = /^(key points?|figures?|fig\.?|tables?|cases?|box|panel|continued|copyright|cite as|doi)\b/i;

const SMALL_WORDS = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'from', 'in', 'into', 'of', 'on', 'or', 'the', 'to', 'vs', 'with']);

/** "PFO AND STROKE IN YOUNG ADULTS" -> "PFO and stroke in young adults" (short words that aren't small words stay as acronyms). */
export function headingCase(heading: string): string {
  if (heading !== heading.toUpperCase()) return heading;
  const words = heading.split(/\s+/).map((w, i) => {
    const lower = w.toLowerCase();
    const letters = w.replace(/[^A-Za-z]/g, '');
    if (letters.length >= 2 && letters.length <= 4 && !SMALL_WORDS.has(lower) && i > 0) return w;
    if (i === 0 && letters.length >= 2 && letters.length <= 3 && !SMALL_WORDS.has(lower)) return w;
    return lower;
  });
  const out = words.join(' ');
  return out.charAt(0).toUpperCase() + out.slice(1);
}

/**
 * A section heading printed in capitals (as reviews and many journals do), e.g.
 * "PERINATAL STROKE". It must stand on its own line, have no lowercase letters,
 * digits, brackets or trailing punctuation, and be followed by body text — which
 * rules out sidebar labels, wrapped all-caps blurbs, table headers and figure labels.
 */
export function isCapsHeading(line: string, next: string | undefined): boolean {
  const t = line.replace(/^\d{1,2}(?:\.\d{1,2})*\.?\s+/, '').trim();
  if (t.length < 4 || t.length > 60) return false;
  if (!/[A-Z]{3}/.test(t) || /[a-z\d()[\]{}]/.test(t)) return false;
  if (/[:;,/\-–.]$/.test(t)) return false;
  if (t.split(/\s+/).length > 8) return false;
  if (NOT_A_HEADING_RE.test(t)) return false;
  return !!next && /[a-z]/.test(next);
}

/** Sections longer than this are split, so the reading map can point somewhere specific. */
export const MAX_SECTION_CHARS = 12_000;
const PART_TARGET_CHARS = 8_000;

/** Splits text into parts of about PART_TARGET_CHARS at sentence ends. */
function splitBySentences(text: string): string[] {
  const sentences = text.split(/(?<=[.!?])\s+(?=[A-Z(\["“])/);
  const parts: string[] = [];
  let current = '';
  for (const sentence of sentences) {
    if (current && current.length + sentence.length > PART_TARGET_CHARS) {
      parts.push(current);
      current = sentence;
    } else {
      current = current ? `${current} ${sentence}` : sentence;
    }
  }
  if (current) parts.push(current);
  return parts;
}

/**
 * An oversized section, split into numbered parts at sentence ends. (Subheadings in
 * mixed case can't be told from body text without font information, and a part
 * named after the wrong subheading would mislead the reading map.)
 */
function splitLongSection(id: string, heading: string, text: string): ArticleSection[] {
  const parts = splitBySentences(text);
  return parts.map((part, i) => ({ id: `${id}.${i + 1}`, heading: `${heading} (part ${i + 1} of ${parts.length})`, text: part }));
}

/** Joins a block of PDF lines into one paragraph, keeping hyphens at line ends. */
function joinLines(lines: string[]): string {
  return lines
    .map((l) => l.trim())
    .filter(Boolean)
    .join(' ')
    .replace(/(\w)- (?=\w)/g, '$1-')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Lines repeated on many pages (running heads, journal footers; often on alternate pages only). */
function repeatedLines(pages: string[][]): Set<string> {
  if (pages.length < 3) return new Set();
  const counts = new Map<string, number>();
  for (const page of pages) {
    for (const line of new Set(page.map((l) => l.trim()).filter((l) => l.length > 0 && l.length < 120))) {
      counts.set(line, (counts.get(line) ?? 0) + 1);
    }
  }
  const min = Math.max(3, Math.ceil(pages.length * 0.3));
  return new Set([...counts].filter(([, n]) => n >= min).map(([line]) => line));
}

/** Characters of real text, ignoring whitespace. */
export function textLength(pages: string[]): number {
  return pages.reduce((n, p) => n + p.replace(/\s/g, '').length, 0);
}

/**
 * Sections from per-page PDF text: split at common headings (Abstract, Methods, …)
 * and at the paper's own all-caps headings, dropping running heads, page numbers,
 * sidebar labels, acknowledgements, funding, disclosures and everything from the
 * references on. Falls back to one section per page when fewer than two headings
 * are found.
 */
export function splitPdfSections(pageTexts: string[]): ArticleSection[] {
  const pages = pageTexts.map((p) => p.split('\n'));
  const repeated = repeatedLines(pages);
  const lines = pages
    .flatMap((p) => p)
    .map((l) => l.trim())
    .filter((t) => t && !repeated.has(t) && !/^\d{1,4}$/.test(t) && !LABEL_LINE_RE.test(t));
  const endMatterFrom = Math.floor(lines.length * END_MATTER_FROM);

  const blocks: { heading: string | null; endMatter: 'skip' | 'stop' | null; lines: string[] }[] = [
    { heading: null, endMatter: null, lines: [] },
  ];
  lines.forEach((t, i) => {
    const known = t.length <= 60 ? t.match(KNOWN_HEADING_RE) : null;
    if (known) {
      const name = known[1];
      const endMatter = STOP_HEADING_RE.test(name) ? 'stop' : SKIP_HEADING_RE.test(name) ? 'skip' : null;
      if (endMatter && i < endMatterFrom) return; // an early sidebar label, not a section: drop the line
      blocks.push({ heading: name, endMatter, lines: [] });
      return;
    }
    if (isCapsHeading(t, lines[i + 1])) {
      blocks.push({ heading: t.replace(/^\d{1,2}(?:\.\d{1,2})*\.?\s+/, ''), endMatter: null, lines: [] });
      return;
    }
    blocks[blocks.length - 1].lines.push(t);
  });

  const headings = blocks.filter((b) => b.heading);
  if (headings.length < 2) {
    const byPage = pageTexts
      .map((p, i) => ({ id: `p${i + 1}`, heading: `Page ${i + 1}`, text: joinLines(p.split('\n')) }))
      .filter((s) => s.text);
    return capSections(byPage);
  }

  const sections: ArticleSection[] = [];
  let n = 0;
  for (const block of blocks) {
    if (block.endMatter === 'stop') break;
    if (block.endMatter === 'skip') continue;
    const text = joinLines(block.lines);
    if (!text) continue;
    const id = block.heading ? `s${++n}` : 's0';
    const heading = block.heading ? headingCase(block.heading) : 'Opening';
    if (text.length > MAX_SECTION_CHARS) sections.push(...splitLongSection(id, heading, text));
    else sections.push({ id, heading, text });
  }
  return capSections(sections);
}

/** Keeps sections whole until the character budget runs out, then cuts the last one. */
export function capSections(sections: ArticleSection[], max = MAX_FULL_TEXT_CHARS): ArticleSection[] {
  const out: ArticleSection[] = [];
  let used = 0;
  for (const s of sections) {
    if (used >= max) break;
    const room = max - used;
    out.push(s.text.length > room ? { ...s, text: s.text.slice(0, room) } : s);
    used += Math.min(s.text.length, room);
  }
  return out;
}

/** All section text, for checking that numbers in the guide come from the article. */
export function sectionsText(sections: ArticleSection[]): string {
  return sections.map((s) => `${s.heading}\n${s.text}`).join('\n\n');
}
