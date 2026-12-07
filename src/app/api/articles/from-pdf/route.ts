// src/app/api/articles/from-pdf/route.ts
// Add an article to the Reading list from a PDF the user uploaded, for when they'd
// rather not look it up or PubMed has no abstract to build a primer from.
//
// The client uploads the file to storage first (article-pdfs/<user>/<new id>.pdf, as
// for any article PDF), then calls this with that id. We read the text, look for the
// article's DOI on its first pages and, if PubMed knows it, use its record (and the
// shared, abstract-based primer). Otherwise the primer, title, journal and year come
// from the PDF's own text. The PDF is attached, so the reader opens straight away.
//
// [trust] The PDF, its text and a primer built from it stay private to the user:
// never cached or shared. The upload is deleted if the article isn't added.
import { NextRequest, NextResponse } from 'next/server';
import { toHttpError } from '@/lib/ai/claude';
import type { AiCallRecord } from '@/lib/ai/usage';
import { logAiCalls } from '@/lib/services/quotaService';
import { TrialSourceError, fetchPubmedRecord, resolvePmid } from '@/lib/trials/pubmed';
import { primerDailyLimit, primersGeneratedToday, supabaseArticleCache } from '@/lib/articles/cache';
import { classifyStudy } from '@/lib/articles/classify';
import { ScannedPdfError, UnreadablePdfError, pdfToPages } from '@/lib/articles/pdf';
import { findDois, titleFromFileName, titleMatchesPdf } from '@/lib/articles/pdfIntake';
import { generatePdfPrimer } from '@/lib/articles/primer';
import { PrimerRateLimitError, getArticleSummary, toMetadata } from '@/lib/articles/summary';
import type { ArticleMetadata, ArticleRead } from '@/lib/articles/types';
import { PDF_BUCKET, authenticate, isMissingSchema, notSetUp, pdfObjectPath } from '@/lib/articles/routeAuth';

export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Reader columns cleared when a PDF replaces whatever the article had. */
const FRESH_READER = { reader_note: null, highlights_at: null, highlights_model: null };

export async function POST(request: NextRequest) {
  let userId: string | null = null;
  const aiCalls: AiCallRecord[] = [];
  let removeUpload: (() => Promise<unknown>) | null = null;
  try {
    // 1. Authentication and input
    const auth = await authenticate(request);
    if (auth instanceof NextResponse) return auth;
    const { db, user } = auth;
    userId = user.id;

    const body = (await request.json().catch(() => ({}))) as { id?: unknown; fileName?: unknown };
    const id = typeof body.id === 'string' ? body.id : '';
    if (!UUID.test(id)) return NextResponse.json({ error: 'Upload the PDF first.' }, { status: 400 });
    const fileName = typeof body.fileName === 'string' ? body.fileName.slice(0, 500) : null;

    // 2. The uploaded PDF and its text
    const path = pdfObjectPath(user.id, id);
    const storage = db.storage.from(PDF_BUCKET);
    const { data: blob, error: downloadError } = await storage.download(path);
    if (downloadError || !blob) return NextResponse.json({ error: 'Upload the PDF first.' }, { status: 400 });
    removeUpload = () => storage.remove([path]);

    let pages: string[];
    try {
      pages = await pdfToPages(new Uint8Array(await blob.arrayBuffer()));
    } catch (err) {
      if (err instanceof ScannedPdfError || err instanceof UnreadablePdfError) {
        await removeUpload();
        return NextResponse.json(
          {
            error:
              err instanceof ScannedPdfError
                ? "This PDF looks like a scan, so its text can't be read. Try downloading the PDF from the publisher or PubMed Central, or add the article by its PMID or DOI instead."
                : err.message,
            scanned: err instanceof ScannedPdfError,
          },
          { status: 422 }
        );
      }
      throw err;
    }
    const pdfColumns = { pages, full_text_source: 'pdf' as const, pdf_path: `storage://${PDF_BUCKET}/${path}` };

    // 3. Which article is it? A DOI on the first pages that PubMed knows, whose title matches.
    const cache = supabaseArticleCache();
    let metadata: ArticleMetadata | null = null;
    let unknownDoi: string | null = null; // a DOI PubMed doesn't have: likely the article's own
    for (const doi of findDois(pages)) {
      try {
        const pmid = await resolvePmid({ kind: 'doi', value: doi });
        const cached = await cache.get(pmid);
        const candidate = cached?.fresh ? cached.metadata : toMetadata(await fetchPubmedRecord(pmid));
        if (titleMatchesPdf(candidate.title, pages)) {
          metadata = candidate;
          break;
        }
      } catch (err) {
        if (err instanceof TrialSourceError && err.status === 404) unknownDoi ??= doi;
        else console.error('PubMed lookup for an uploaded PDF failed:', err);
      }
    }

    // 4a. PubMed knows it: reopen the user's copy if they have one
    if (metadata) {
      const existing = await db.from('article_reads').select('*').eq('pmid', metadata.pmid).maybeSingle();
      if (existing.error) {
        if (isMissingSchema(existing.error)) return notSetUp();
        throw new Error(existing.error.message);
      }
      if (existing.data) {
        const article = existing.data as ArticleRead;
        if (article.pdf_path) {
          await removeUpload();
          return NextResponse.json({ article, existing: true });
        }
        // Their copy has no PDF yet: this one becomes it.
        const target = pdfObjectPath(user.id, article.id);
        const moved = await storage.move(path, target);
        if (moved.error) {
          console.error('Moving an uploaded PDF failed:', moved.error.message);
          await removeUpload();
          return NextResponse.json({ article, existing: true });
        }
        removeUpload = null;
        const updated = await db
          .from('article_reads')
          .update({ ...pdfColumns, pdf_path: `storage://${PDF_BUCKET}/${target}`, ...FRESH_READER })
          .eq('id', article.id)
          .select()
          .single();
        if (updated.error) {
          if (isMissingSchema(updated.error)) return notSetUp('add_article_reader.sql');
          throw new Error(updated.error.message);
        }
        await db.from('article_annotations').delete().eq('article_read_id', article.id).eq('source', 'ai');
        return NextResponse.json({ article: updated.data as ArticleRead, existing: true });
      }
    }

    // 4b. Primer: the shared abstract one when PubMed has an abstract, otherwise from the PDF
    const limit = primerDailyLimit();
    const checkRateLimit = async () => {
      if ((await primersGeneratedToday(user.id)) >= limit) throw new PrimerRateLimitError(limit);
    };
    let row: Record<string, unknown>;
    if (metadata) {
      const found = metadata;
      const summary = await getArticleSummary(
        found.pmid,
        {
          cache,
          fetchRecord: async () => found,
          checkRateLimit,
          primerWithoutAbstract: async () => (await generatePdfPrimer(pages, aiCalls)).primer,
        },
        aiCalls
      );
      row = {
        pmid: summary.metadata.pmid,
        doi: summary.metadata.doi,
        pmcid: summary.metadata.pmcid,
        title: summary.metadata.title,
        journal: summary.metadata.journal,
        year: summary.metadata.year,
        abstract: summary.metadata.abstract || null,
        publication_types: summary.metadata.publicationTypes,
        study_kind: classifyStudy(summary.metadata.publicationTypes),
        primer: summary.primer,
      };
    } else {
      await checkRateLimit();
      const fromPdf = await generatePdfPrimer(pages, aiCalls);
      row = {
        pmid: null,
        doi: unknownDoi,
        pmcid: null,
        title: fromPdf.title || titleFromFileName(fileName),
        journal: fromPdf.journal,
        year: fromPdf.year,
        abstract: null,
        publication_types: [],
        study_kind: 'other',
        primer: fromPdf.primer,
      };
    }
    if (aiCalls.length > 0) await logAiCalls(user.id, 'article_primer', aiCalls);
    aiCalls.length = 0; // logged; don't log again if saving fails

    // 5. Save the user's copy, with the PDF attached
    const inserted = await db
      .from('article_reads')
      .insert({ id, ...row, ...pdfColumns })
      .select()
      .single();
    if (inserted.error) {
      // Added twice at once (e.g. a double tap): return the row that won.
      if (inserted.error.code === '23505' && row.pmid) {
        const again = await db.from('article_reads').select('*').eq('pmid', row.pmid).single();
        if (!again.error) {
          await removeUpload();
          return NextResponse.json({ article: again.data as ArticleRead, existing: true });
        }
      }
      if (isMissingSchema(inserted.error)) {
        await removeUpload();
        return notSetUp('add_article_reader.sql');
      }
      throw new Error(inserted.error.message);
    }
    removeUpload = null;
    return NextResponse.json({ article: inserted.data as ArticleRead, existing: false }, { status: 201 });
  } catch (error) {
    if (removeUpload) await removeUpload().catch(() => undefined);
    if (error instanceof TrialSourceError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof PrimerRateLimitError) {
      return NextResponse.json({ error: error.message }, { status: 429 });
    }
    console.error('Error adding article from PDF:', error);
    if (userId && aiCalls.length > 0) await logAiCalls(userId, 'article_primer', aiCalls);
    const { status, message } = toHttpError(error);
    return NextResponse.json({ error: `Couldn't add the article: ${message}` }, { status });
  }
}
