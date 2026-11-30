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
