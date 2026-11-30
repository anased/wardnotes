// src/lib/articles/textMatch.ts
// Find a quote in PDF text and turn it into highlight boxes. Used on the server (to
// keep only AI quotes that really are in the PDF) and in the reader (to place them on
// the rendered text layer). Client-safe.
//
// Matching is "loose but exact": case, spacing, line breaks, hyphens and dashes,
// curly quotes and ligatures are ignored, so layout differences between PDF text
// extractions don't matter; every other character must match.
import type { HighlightRect } from './types';

const LIGATURES: Record<string, string> = { 'ﬀ': 'ff', 'ﬁ': 'fi', 'ﬂ': 'fl', 'ﬃ': 'ffi', 'ﬄ': 'ffl', 'ﬅ': 'st', 'ﬆ': 'st' };
const DROP = /[\s ­  \-‐-―−]/;

/** Normalised form of one character: '' to drop it, or one or more characters. */
function normChar(c: string): string {
  if (DROP.test(c)) return '';
  if (LIGATURES[c]) return LIGATURES[c];
  if (/[‘’‚′`]/.test(c)) return "'";
  if (/[“”„″]/.test(c)) return '"';
  if (c === '·') return '.';
  return c.toLowerCase();
}

/** The loose form of a string (see the file comment). */
export function looseText(s: string): string {
  let out = '';
  for (const c of s) out += normChar(c);
  return out;
}

/** Words in a quote, for a minimum-length check. */
export function wordCount(s: string): number {
  return s.trim().split(/\s+/).filter(Boolean).length;
}

/** True when the quote (at least 4 words) appears in the text. */
export function quoteInText(quote: string, text: string): boolean {
  const q = looseText(quote);
  return wordCount(quote) >= 4 && q.length >= 15 && looseText(text).includes(q);
}

/** The page (1-based) that contains the quote, preferring the one suggested. */
export function findQuotePage(quote: string, pages: string[], suggested?: number): number | null {
  if (suggested && suggested >= 1 && suggested <= pages.length && quoteInText(quote, pages[suggested - 1])) return suggested;
  for (let i = 0; i < pages.length; i++) if (quoteInText(quote, pages[i])) return i + 1;
  return null;
}

// ---------------------------------------------------------------------------
// DOM (reader): text layer -> Range -> boxes

interface Position {
  node: Text;
  offset: number;
}

/** Loose text of a set of text nodes, with each loose character mapped back to its source. */
export function indexTextNodes(nodes: Text[]): { text: string; map: Position[] } {
  let text = '';
  const map: Position[] = [];
  for (const node of nodes) {
    const data = node.data;
    for (let i = 0; i < data.length; i++) {
      const n = normChar(data[i]);
      for (const ch of n) {
        text += ch;
        map.push({ node, offset: i });
      }
    }
  }
  return { text, map };
}

/** Text nodes under an element, in document order. */
export function textNodesIn(root: Node): Text[] {
  const walker = root.ownerDocument!.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  const out: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) out.push(n as Text);
  return out;
}

/** A DOM Range covering the quote inside the element, or null if it isn't there. */
export function rangeForQuote(root: Element, quote: string): Range | null {
  const q = looseText(quote);
  if (!q) return null;
  const { text, map } = indexTextNodes(textNodesIn(root));
  const at = text.indexOf(q);
  if (at < 0) return null;
  const start = map[at];
  const end = map[at + q.length - 1];
  const range = root.ownerDocument!.createRange();
  range.setStart(start.node, start.offset);
  range.setEnd(end.node, end.offset + 1);
  return range;
}

/**
 * Boxes for a range, as fractions of the page element's size, with boxes on the same
 * line merged. Fractions keep highlights in place at any zoom.
 */
export function rectsForRange(range: Range, page: Element): HighlightRect[] {
  const box = page.getBoundingClientRect();
  if (!box.width || !box.height) return [];
  const raw = Array.from(range.getClientRects())
    .filter((r) => r.width > 0.5 && r.height > 0.5)
    .map((r) => ({ x: (r.left - box.left) / box.width, y: (r.top - box.top) / box.height, w: r.width / box.width, h: r.height / box.height }));
  return mergeRects(raw);
}

/** Merges boxes that sit on the same line and touch or overlap. */
export function mergeRects(rects: HighlightRect[]): HighlightRect[] {
  const sorted = [...rects].sort((a, b) => a.y - b.y || a.x - b.x);
  const out: HighlightRect[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    const sameLine = last && Math.abs(last.y - r.y) < Math.min(last.h, r.h) * 0.5;
    if (sameLine && r.x <= last.x + last.w + 0.01) {
      const right = Math.max(last.x + last.w, r.x + r.w);
      const top = Math.min(last.y, r.y);
      const bottom = Math.max(last.y + last.h, r.y + r.h);
      last.x = Math.min(last.x, r.x);
      last.w = right - last.x;
      last.y = top;
      last.h = bottom - top;
    } else {
      out.push({ ...r });
    }
  }
  return out.map((r) => ({ x: round(r.x), y: round(r.y), w: round(r.w), h: round(r.h) }));
}

const round = (n: number) => Math.round(n * 10000) / 10000;

// ---------------------------------------------------------------------------
// Whole sentences

const ABBREVIATIONS = new Set([
  'al', 'e.g', 'eg', 'i.e', 'ie', 'vs', 'cf', 'ca', 'approx', 'dr', 'mr', 'mrs', 'ms', 'prof', 'st', 'no', 'nos',
  'fig', 'figs', 'ref', 'refs', 'vol', 'pp', 'inc', 'ltd', 'jr', 'sr', 'etc', 'min', 'max', 'mo', 'yr', 'yrs', 'wk',
]);
const CLOSERS = '"”’)]';
const MAX_EXTEND = 350;
const MAX_SENTENCE_QUOTE = 900;

/** True when text[k] ends a sentence: . ? or ! that isn't a decimal point, an abbreviation or an initial, followed by a space (after any closing quote or citation number) and the start of a new sentence. */
export function isSentenceEnd(text: string, k: number): boolean {
  const c = text[k];
  if (c !== '.' && c !== '?' && c !== '!') return false;
  if (c === '.') {
    if (/\d/.test(text[k - 1] ?? '') && /\d/.test(text[k + 1] ?? '')) return false; // 0.75
    const word = text.slice(Math.max(0, k - 8), k).match(/([A-Za-z.]+)$/)?.[1] ?? '';
    if (ABBREVIATIONS.has(word.toLowerCase())) return false;
    if (/^[A-Z]$/.test(word)) return false; // an initial: "J. Smith"
  }
  let i = k + 1;
  while (i < text.length && CLOSERS.includes(text[i])) i++;
  // Superscript citation numbers glued to the full stop: "years.10,11 Next"
  if (/[A-Za-z)%\]]/.test(text[k - 1] ?? '')) while (i < text.length && /[\d,–-]/.test(text[i])) i++;
  if (i < text.length && !/\s/.test(text[i])) return false;
  while (i < text.length && /\s/.test(text[i])) i++;
  return i >= text.length || /[A-Z0-9"“(\[]/.test(text[i]);
}

/**
 * A line break that ends a heading or label rather than wrapping a sentence: the line
 * before it is short and has no closing punctuation, and the next line starts with a capital.
 */
export function isHeadingBreak(text: string, k: number): boolean {
  if (text[k] !== '\n') return false;
  const lineStart = text.lastIndexOf('\n', k - 1) + 1;
  const line = text.slice(lineStart, k).trim();
  if (!line || line.length > 50 || /[.,;:\-–(]$/.test(line)) return false;
  const next = text.slice(k + 1).match(/^\s*(\S)/)?.[1] ?? '';
  return /[A-Z]/.test(next);
}

/** Where the sentence after the one ending at k starts. */
function nextSentenceStart(text: string, k: number): number {
  let i = k + 1;
  while (i < text.length && CLOSERS.includes(text[i])) i++;
  while (i < text.length && /[\d,–-]/.test(text[i]) && /[A-Za-z)%\]]/.test(text[k - 1] ?? '')) i++;
  while (i < text.length && /\s/.test(text[i])) i++;
  return i;
}

/** A table row or figure label rather than prose: several numbers and hardly any lowercase words. */
export function looksTabular(quote: string): boolean {
  const numbers = quote.match(/\d+(?:[.,]\d+)?/g)?.length ?? 0;
  const words = quote.match(/\b[a-z]{3,}\b/g)?.length ?? 0;
  return numbers >= 4 && words < 5;
}

/**
 * Widens a quote found in the page text to whole sentences: back to the start of its
 * first sentence and on to the end of its last. Table rows are left alone, and so is
 * a side whose sentence boundary is too far away to find safely.
 */
export function expandToSentences(quote: string, pageText: string): string {
  if (looksTabular(quote)) return quote;
  const q = looseText(quote);
  if (!q) return quote;
  // Loose page text, mapped back to positions in the original.
  let loose = '';
  const map: number[] = [];
  for (let i = 0; i < pageText.length; i++) {
    for (const ch of normChar(pageText[i])) {
      loose += ch;
      map.push(i);
    }
  }
  const at = loose.indexOf(q);
  if (at < 0) return quote;
  let start = map[at];
  let end = map[at + q.length - 1]; // inclusive

  // Back to the start of the sentence.
  const startsSentence = start === 0 || [...Array(Math.min(start, 12)).keys()].some((d) => {
    const k = start - 1 - d;
    return isSentenceEnd(pageText, k) && nextSentenceStart(pageText, k) === start;
  });
  if (!startsSentence) {
    for (let k = start - 1; k >= Math.max(0, start - MAX_EXTEND); k--) {
      if (isSentenceEnd(pageText, k)) {
        start = nextSentenceStart(pageText, k);
        break;
      }
      if (isHeadingBreak(pageText, k)) {
        start = k + 1;
        while (start < pageText.length && /\s/.test(pageText[start])) start++;
        break;
      }
      if (k === 0) start = 0;
    }
  }

  // On to the end of the sentence (including a closing quote or bracket).
  if (!isSentenceEnd(pageText, end)) {
    for (let k = end + 1; k <= Math.min(pageText.length - 1, end + MAX_EXTEND); k++) {
      if (isSentenceEnd(pageText, k)) {
        end = k;
        break;
      }
    }
  }
  while (end + 1 < pageText.length && CLOSERS.includes(pageText[end + 1]) && pageText[end + 1] !== ')') end++;

  const widened = pageText
    .slice(start, end + 1)
    .replace(/(\w)-\s*\n\s*(\w)/g, '$1-$2')
    .replace(/\s+/g, ' ')
    .trim();
  return widened.length > MAX_SENTENCE_QUOTE ? quote : widened;
}

/**
 * AI highlights saved before quotes were widened to whole sentences: the ones whose
 * quote would change, with the new quote (their boxes must be placed again).
 */
export function sentenceRepairs<T extends { id: string; source: string; page: number; quote: string }>(
  annotations: T[],
  pages: string[] | null | undefined
): { id: string; quote: string }[] {
  if (!pages?.length) return [];
  const out: { id: string; quote: string }[] = [];
  for (const a of annotations) {
    if (a.source !== 'ai') continue;
    const text = pages[a.page - 1];
    if (!text) continue;
    const widened = expandToSentences(a.quote, text);
    if (widened !== a.quote) out.push({ id: a.id, quote: widened });
  }
  return out;
}
