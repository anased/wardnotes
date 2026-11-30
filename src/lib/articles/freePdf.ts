// src/lib/articles/freePdf.ts
// Find a free PDF of an article, so every article opens in the same PDF reader:
//   1. Europe PMC's rendering of the PubMed Central copy (covers most PMC articles,
//      including author manuscripts)
//   2. the PubMed Central open-access service's PDF link (open-access subset)
//   3. an open-access PDF that Unpaywall knows of (needs UNPAYWALL_EMAIL or NCBI_EMAIL)
// Every candidate must really be a PDF with a text layer; otherwise the next is tried.
// No AI, nothing charged. Server-side only.
import { pdfToPages } from './pdf';

const FETCH_TIMEOUT_MS = 20_000;
export const MAX_PDF_BYTES = 25 * 1024 * 1024;

export interface FreePdf {
  source: 'pmc' | 'unpaywall';
  url: string;
  bytes: Uint8Array;
  pages: string[];
}

type Fetch = typeof fetch;

export function europePmcPdfUrl(pmcid: string): string {
  return `https://europepmc.org/backend/ptpmcrender.fcgi?accid=${encodeURIComponent(pmcid)}&blobtype=pdf`;
}

/** The PDF link in a PMC OA service response, as https; null if the article isn't in the open-access subset. */
export function parsePmcOaPdfLink(xml: string): string | null {
  for (const m of xml.matchAll(/<link\b[^>]*>/g)) {
    const tag = m[0];
    if (!/format="pdf"/.test(tag)) continue;
    const href = tag.match(/href="([^"]+)"/)?.[1];
    if (href) return href.replace(/^ftp:\/\//i, 'https://');
  }
  return null;
}

export async function pmcOaPdfUrl(pmcid: string, fetchImpl: Fetch = fetch): Promise<string | null> {
  try {
    const res = await fetchImpl(`https://www.ncbi.nlm.nih.gov/pmc/utils/oa/oa.fcgi?id=${encodeURIComponent(pmcid)}`, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      cache: 'no-store',
    });
    return res.ok ? parsePmcOaPdfLink(await res.text()) : null;
  } catch (err) {
    console.error(`PMC OA lookup failed for ${pmcid}:`, err);
    return null;
  }
}

interface UnpaywallLocation {
  url_for_pdf?: string | null;
}

/** Open-access PDF links Unpaywall knows for a DOI, best first. */
export async function unpaywallPdfUrls(doi: string, fetchImpl: Fetch = fetch): Promise<string[]> {
  const email = process.env.UNPAYWALL_EMAIL || process.env.NCBI_EMAIL;
  if (!email) return []; // Unpaywall requires a contact email
  try {
    const res = await fetchImpl(
      `https://api.unpaywall.org/v2/${encodeURIComponent(doi)}?email=${encodeURIComponent(email)}`,
      { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), cache: 'no-store' }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { is_oa?: boolean; best_oa_location?: UnpaywallLocation | null; oa_locations?: UnpaywallLocation[] };
    if (!data.is_oa) return [];
    const urls = [data.best_oa_location, ...(data.oa_locations ?? [])]
      .map((l) => l?.url_for_pdf)
      .filter((u): u is string => !!u && /^https:\/\//i.test(u));
    return [...new Set(urls)].slice(0, 3);
  } catch (err) {
    console.error(`Unpaywall lookup failed for ${doi}:`, err);
    return [];
  }
}

/** Downloads a PDF (size- and time-limited); null if it isn't one or the download fails. */
export async function downloadPdf(url: string, fetchImpl: Fetch = fetch): Promise<Uint8Array | null> {
  try {
    const res = await fetchImpl(url, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      redirect: 'follow',
      headers: { Accept: 'application/pdf' },
    });
    if (!res.ok || !res.body) return null;
    if (Number(res.headers.get('content-length') ?? 0) > MAX_PDF_BYTES) return null;
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_PDF_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const c of chunks) {
      bytes.set(c, offset);
      offset += c.length;
    }
    // Landing pages and paywalls answer with HTML: only real PDFs count.
    return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 ? bytes : null;
  } catch (err) {
    console.error(`PDF download failed (${url}):`, err);
    return null;
  }
}

export interface FreePdfDeps {
  fetchImpl?: Fetch;
  toPages?: (bytes: Uint8Array) => Promise<string[]>;
}

/** The first free PDF with readable text, or null. */
export async function findFreePdf(ids: { pmcid: string | null; doi: string | null }, deps: FreePdfDeps = {}): Promise<FreePdf | null> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const toPages = deps.toPages ?? pdfToPages;

  const candidates: { source: FreePdf['source']; url: () => Promise<string | string[] | null> }[] = [];
  if (ids.pmcid) {
    candidates.push({ source: 'pmc', url: async () => europePmcPdfUrl(ids.pmcid!) });
    candidates.push({ source: 'pmc', url: () => pmcOaPdfUrl(ids.pmcid!, fetchImpl) });
  }
  if (ids.doi) candidates.push({ source: 'unpaywall', url: () => unpaywallPdfUrls(ids.doi!, fetchImpl) });

  for (const candidate of candidates) {
    const found = await candidate.url();
    for (const url of Array.isArray(found) ? found : found ? [found] : []) {
      const bytes = await downloadPdf(url, fetchImpl);
      if (!bytes) continue;
      try {
        return { source: candidate.source, url, bytes, pages: await toPages(bytes) };
      } catch {
        // Scanned or unreadable: try the next one.
      }
    }
  }
  return null;
}
