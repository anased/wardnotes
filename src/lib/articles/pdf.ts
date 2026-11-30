// src/lib/articles/pdf.ts
// Text from a PDF, page by page. Server-side only.
// The reader shows the PDF itself; this text is what the AI reads to choose highlights,
// and its quotes are matched back onto the rendered pages.
import { extractText, getDocumentProxy } from 'unpdf';

/** User-facing message for a PDF with no readable text (see docs/deep-read-plan.md). */
export const SCANNED_PDF_MESSAGE =
  "This PDF looks like a scan, so its text can't be read. Try downloading the PDF from the publisher or PubMed Central instead. You can still use the primer, which is based on the abstract.";

export class ScannedPdfError extends Error {
  status = 422;
  constructor() {
    super(SCANNED_PDF_MESSAGE);
    this.name = 'ScannedPdfError';
  }
}

export class UnreadablePdfError extends Error {
  status = 422;
  constructor() {
    super("This file couldn't be opened as a PDF. Check that it's the article's PDF and try again.");
    this.name = 'UnreadablePdfError';
  }
}

/** Less text than this overall, or per page, means there's no usable text layer. */
const MIN_TOTAL_CHARS = 1_500;
const MIN_CHARS_PER_PAGE = 150;

export function looksScanned(pages: string[]): boolean {
  const chars = textLength(pages);
  return chars < MIN_TOTAL_CHARS || chars / Math.max(1, pages.length) < MIN_CHARS_PER_PAGE;
}

/** "%PDF-": every PDF starts with it. */
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d];

export async function extractPdfPages(bytes: Uint8Array): Promise<string[]> {
  if (!PDF_MAGIC.every((b, i) => bytes[i] === b)) {
    throw new UnreadablePdfError();
  }
  try {
    const pdf = await getDocumentProxy(bytes);
    const { text } = await extractText(pdf, { mergePages: false });
    return text;
  } catch (err) {
    console.error('PDF text extraction failed:', err);
    throw new UnreadablePdfError();
  }
}

/** Characters of real text, ignoring whitespace. */
export function textLength(pages: string[]): number {
  return pages.reduce((n, p) => n + p.replace(/\s/g, '').length, 0);
}

/** Text of each page; throws ScannedPdfError when the PDF has no usable text layer. */
export async function pdfToPages(bytes: Uint8Array): Promise<string[]> {
  const pages = await extractPdfPages(bytes);
  if (looksScanned(pages)) throw new ScannedPdfError();
  return pages.map((p) => p.replace(/[ \t]+/g, ' ').trim());
}
