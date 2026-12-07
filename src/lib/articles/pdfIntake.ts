// src/lib/articles/pdfIntake.ts
// Adding an article from an uploaded PDF: find which article it is from its text.
// Pure; server and tests.

/** Pages searched for the article's own DOI (references, with their DOIs, come later). */
const DOI_PAGES = 2;
const MAX_DOI_CANDIDATES = 3;

/** DOIs printed on the PDF's first pages, in order of appearance, without duplicates. */
export function findDois(pages: string[]): string[] {
  const text = pages.slice(0, DOI_PAGES).join('\n');
  const found: string[] = [];
  for (const m of text.matchAll(/\b(10\.\d{4,9}\/[^\s"<>]+)/g)) {
    const doi = m[1].replace(/[?#].*$/, '').replace(/[.,;:)\]}>'"]+$/, '');
    if (doi.length > 8 && !found.some((d) => d.toLowerCase() === doi.toLowerCase())) found.push(doi);
    if (found.length >= MAX_DOI_CANDIDATES) break;
  }
  return found;
}

function words(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4);
}

/**
 * Whether a PubMed title belongs to this PDF: most of its longer words appear on the
 * first pages. Guards against a DOI on page 1 that points at another article.
 */
export function titleMatchesPdf(title: string, pages: string[]): boolean {
  const titleWords = [...new Set(words(title))];
  if (titleWords.length === 0) return false;
  const text = new Set(words(pages.slice(0, DOI_PAGES).join(' ')));
  const hits = titleWords.filter((w) => text.has(w)).length;
  return hits / titleWords.length >= 0.6;
}

/** A title from the file name, when nothing better is known ("my_paper-final.pdf" → "my paper final"). */
export function titleFromFileName(name: string | null | undefined): string {
  const base = (name ?? '')
    .replace(/\.pdf$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return base.slice(0, 300) || 'Uploaded article';
}
