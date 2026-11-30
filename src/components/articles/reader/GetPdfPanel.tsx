'use client';

import { useEffect, useRef, useState } from 'react';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import { MAX_PDF_BYTES, findFreePdf, uploadArticlePdf } from '@/lib/supabase/articleReads';
import type { ArticleRead } from '@/lib/articles/types';

interface GetPdfPanelProps {
  article: ArticleRead;
  onReady: (article: ArticleRead) => void;
  /** Compact "Replace PDF" button instead of the full panel (the article already has a PDF). */
  compact?: boolean;
}

/**
 * Gets the article's PDF: looks for a free copy once (Europe PMC / PubMed Central,
 * then Unpaywall); otherwise the user uploads it.
 */
export default function GetPdfPanel({ article, onReady, compact = false }: GetPdfPanelProps) {
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (compact || article.pdf_path || searched || (!article.pmcid && !article.doi)) return;
    let cancelled = false;
    setSearching(true);
    findFreePdf(article.id)
      .then((r) => {
        if (!cancelled && r.found && r.article) onReady(r.article);
      })
      .catch((err) => console.error('Free PDF search failed:', err))
      .finally(() => {
        if (!cancelled) {
          setSearching(false);
          setSearched(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [article.id, article.pdf_path, article.pmcid, article.doi, compact, searched, onReady]);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    if (file.size > MAX_PDF_BYTES) return setError('That PDF is larger than 25 MB.');
    setUploading(true);
    try {
      onReady(await uploadArticlePdf(article.id, file));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read the PDF. Please try again.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const picker = (
    <>
      <input
        ref={fileRef}
        type="file"
        accept="application/pdf,.pdf"
        className="sr-only"
        aria-label="Upload the article PDF"
        onChange={(e) => upload(e.target.files?.[0])}
      />
      <Button variant={compact ? 'outline' : 'primary'} isLoading={uploading} onClick={() => fileRef.current?.click()}>
        {uploading ? 'Reading the PDF…' : compact ? 'Replace PDF' : 'Upload PDF'}
      </Button>
    </>
  );

  if (compact) {
    return (
      <div className="flex flex-col items-end gap-1">
        {picker}
        {error && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <section className="p-6 space-y-3 text-center bg-white rounded-lg shadow dark:bg-gray-800">
      {searching ? (
        <p className="inline-flex items-center gap-2 text-gray-700 dark:text-gray-300">
          <Spinner size="sm" color="primary" /> Looking for a free PDF…
        </p>
      ) : (
        <>
          <h2 className="text-lg font-medium">Add the PDF to start reading</h2>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            {article.pmcid || article.doi
              ? "We couldn't find a free copy. Download the PDF from the journal and upload it here."
              : 'Download the PDF from the journal and upload it here.'}{' '}
            It stays private to you.
          </p>
          <div>{picker}</div>
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
    </section>
  );
}
