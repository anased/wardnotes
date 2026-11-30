// src/app/api/articles/[id]/free-pdf/route.ts
// Find a free PDF of one of the user's articles (Europe PMC / PubMed Central, then
// Unpaywall), save it to the user's private folder and store its page text, so the
// article opens in the PDF reader like an uploaded one. No AI and nothing charged.
import { NextRequest, NextResponse } from 'next/server';
import { findFreePdf } from '@/lib/articles/freePdf';
import {
  PDF_BUCKET,
  authenticate,
  isMissingSchema,
  loadArticle,
  notSetUp,
  pdfObjectPath,
} from '@/lib/articles/routeAuth';

export const maxDuration = 60;

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authenticate(request);
    if (auth instanceof NextResponse) return auth;
    const article = await loadArticle(auth.db, (await params).id);
    if (article instanceof NextResponse) return article;
    if (article.pdf_path) return NextResponse.json({ found: true, article });

    const pdf = await findFreePdf({ pmcid: article.pmcid, doi: article.doi });
    if (!pdf) return NextResponse.json({ found: false });

    const path = pdfObjectPath(auth.user.id, article.id);
    const { error: uploadError } = await auth.db.storage
      .from(PDF_BUCKET)
      .upload(path, pdf.bytes, { contentType: 'application/pdf', upsert: true });
    if (uploadError) throw new Error(`storage: ${uploadError.message}`);

    const { data, error } = await auth.db
      .from('article_reads')
      .update({ pages: pdf.pages, full_text_source: pdf.source, pdf_path: `storage://${PDF_BUCKET}/${path}` })
      .eq('id', article.id)
      .select()
      .single();
    if (error) {
      if (isMissingSchema(error)) return notSetUp('add_article_reader.sql');
      throw new Error(error.message);
    }
    return NextResponse.json({ found: true, article: data });
  } catch (error) {
    console.error('Error finding a free PDF:', error);
    return NextResponse.json({ error: "Couldn't look for a free PDF. Please try again." }, { status: 500 });
  }
}
