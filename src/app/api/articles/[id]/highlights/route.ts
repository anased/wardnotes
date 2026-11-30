// src/app/api/articles/[id]/highlights/route.ts
// AI highlights for one of the user's articles: one model call over the PDF's text
// returns passages to highlight (each found word for word on its page) with notes and
// some questions, plus the end-of-article note. Replaces any earlier AI highlights;
// the user's own annotations are kept. Charged to the AI-assist (note_improvement)
// quota, logged as article_highlights, refunded if it fails.
import { NextRequest, NextResponse } from 'next/server';
import { toHttpError } from '@/lib/ai/claude';
import type { AiCallRecord } from '@/lib/ai/usage';
import { checkAndIncrementQuota, logAiCalls, refundQuota } from '@/lib/services/quotaService';
import { HighlightsError, highlightArticle } from '@/lib/articles/highlights';
import { authenticate, isMissingSchema, loadArticle, notSetUp } from '@/lib/articles/routeAuth';

export const maxDuration = 300;

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  let chargedUserId: string | null = null;
  const aiCalls: AiCallRecord[] = [];
  try {
    const auth = await authenticate(request);
    if (auth instanceof NextResponse) return auth;
    const article = await loadArticle(auth.db, (await params).id);
    if (article instanceof NextResponse) return article;
    if (!article.pdf_path || !article.pages?.length) {
      return NextResponse.json({ error: 'Add the PDF first.', needsPdf: true }, { status: 409 });
    }

    const quota = await checkAndIncrementQuota(auth.user.id, 'note_improvement');
    if (!quota.allowed) {
      return NextResponse.json(
        { error: 'Quota exceeded', message: quota.message, quota: { used: quota.used, limit: quota.limit, remaining: 0 } },
        { status: 429 }
      );
    }
    chargedUserId = auth.user.id;

    const { highlights, note, model } = await highlightArticle(
      { title: article.title, journal: article.journal, year: article.year, studyKind: article.study_kind },
      article.pages,
      aiCalls
    );
    await logAiCalls(auth.user.id, 'article_highlights', aiCalls);
    aiCalls.length = 0; // logged

    const { error: clearError } = await auth.db.from('article_annotations').delete().eq('article_read_id', article.id).eq('source', 'ai');
    if (clearError) {
      if (isMissingSchema(clearError)) throw Object.assign(new Error('not set up'), { notSetUp: true });
      throw new Error(clearError.message);
    }
    const { data: annotations, error: insertError } = await auth.db
      .from('article_annotations')
      .insert(highlights.map((h) => ({ article_read_id: article.id, source: 'ai', ...h })))
      .select();
    if (insertError) throw new Error(insertError.message);

    const { data: updated, error: updateError } = await auth.db
      .from('article_reads')
      .update({ reader_note: note, highlights_at: new Date().toISOString(), highlights_model: model })
      .eq('id', article.id)
      .select()
      .single();
    if (updateError) throw new Error(updateError.message);

    return NextResponse.json({
      article: updated,
      annotations: annotations ?? [],
      quota: { used: quota.used, limit: quota.limit, remaining: quota.remaining },
    });
  } catch (error) {
    console.error('Error highlighting article:', error);
    if (chargedUserId) {
      if (aiCalls.length > 0) await logAiCalls(chargedUserId, 'article_highlights', aiCalls);
      await refundQuota(chargedUserId, 'note_improvement', error instanceof Error ? error.message : String(error), 'article_highlights');
    }
    if ((error as { notSetUp?: boolean }).notSetUp) return notSetUp('add_article_reader.sql');
    if (error instanceof HighlightsError) return NextResponse.json({ error: error.message }, { status: error.status });
    const { status, message } = toHttpError(error);
    return NextResponse.json({ error: `Couldn't highlight the article: ${message}` }, { status });
  }
}
