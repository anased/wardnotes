'use client';

import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import TopicSelect from '@/components/topics/TopicSelect';
import { addArticle, addArticleFromPdf, type AddArticleResult } from '@/lib/supabase/articleReads';
import { addTopicsTo } from '@/lib/supabase/contentTopics';

interface AddArticleFormProps {
  onAdded: (result: AddArticleResult) => void;
  /** Focus the box (e.g. arriving from "New content" > Article). Re-focuses each time it turns true. */
  autoFocus?: boolean;
  /** Topics to start with (e.g. arriving from a topic page). */
  initialTopicIds?: string[];
}

/**
 * "Add article" box: a PMID, DOI, PMC ID or link, then the primer (about 10 s).
 * Or upload (or drop) the PDF itself, when the user would rather not look it up or
 * PubMed has no abstract: the primer is then built from the full text.
 */
export default function AddArticleForm({ onAdded, autoFocus = false, initialTopicIds }: AddArticleFormProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [source, setSource] = useState('');
  const [topicIds, setTopicIds] = useState<string[]>(initialTopicIds ?? []);

  useEffect(() => {
    if (initialTopicIds?.length) setTopicIds((ids) => [...new Set([...ids, ...initialTopicIds])]);
  }, [initialTopicIds?.join(',')]);

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);
  const fileRef = useRef<HTMLInputElement>(null);
  /** What's being added: a looked-up article or an uploaded PDF. */
  const [busy, setBusy] = useState<'source' | 'pdf' | null>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');

  const add = async (kind: 'source' | 'pdf', run: () => Promise<AddArticleResult>) => {
    if (busy) return;
    setBusy(kind);
    setError('');
    try {
      const result = await run();
      // An article already in the list keeps its topics and gains these
      await addTopicsTo('article', result.article.id, topicIds).catch((err) =>
        console.error('Error saving article topics:', err)
      );
      setSource('');
      setTopicIds([]);
      onAdded(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!source.trim()) return;
    add('source', () => addArticle(source.trim()));
  };

  const uploadPdf = (file: File | undefined) => {
    if (file) add('pdf', () => addArticleFromPdf(file));
  };

  const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer.types).includes('Files');
  const onDragOver = (e: DragEvent) => {
    if (!hasFiles(e) || busy) return;
    e.preventDefault();
    setDragging(true);
  };
  const onDragLeave = (e: DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
  };
  const onDrop = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    setDragging(false);
    if (!busy) uploadPdf(e.dataTransfer.files[0]);
  };

  return (
    <form
      onSubmit={submit}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={`p-4 bg-white rounded-lg shadow dark:bg-gray-800 transition-shadow ${
        dragging ? 'ring-2 ring-primary-500 ring-offset-2 dark:ring-offset-gray-900' : ''
      }`}
    >
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="flex-1">
          <Input
            ref={inputRef}
            aria-label="Article PMID, DOI or link"
            placeholder="Paste a PMID, DOI, or PubMed / journal link"
            value={source}
            onChange={(e) => setSource(e.target.value)}
            disabled={!!busy}
            className="mb-0"
          />
        </div>
        <div className="flex gap-2">
          <Button type="submit" isLoading={busy === 'source'} disabled={!source.trim() || !!busy}>
            {busy === 'source' ? 'Reading the abstract…' : 'Add article'}
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/pdf,.pdf"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => uploadPdf(e.target.files?.[0])}
          />
          <Button
            type="button"
            variant="outline"
            isLoading={busy === 'pdf'}
            disabled={!!busy}
            onClick={() => fileRef.current?.click()}
            title="Add the article from its PDF instead"
          >
            {busy === 'pdf' ? 'Reading the PDF…' : 'Upload PDF'}
          </Button>
        </div>
      </div>
      <TopicSelect
        label="Topics (optional)"
        value={topicIds}
        onChange={setTopicIds}
        placeholder="File it under topics…"
      />
      {error ? (
        <p role="alert" className="-mt-2 text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      ) : busy === 'pdf' ? (
        <p role="status" className="-mt-2 text-sm text-gray-600 dark:text-gray-400">
          Reading the PDF and writing the primer. This takes up to half a minute.
        </p>
      ) : (
        <p className="-mt-2 text-sm text-gray-600 dark:text-gray-400">
          You&apos;ll get a quick primer: the question, the bottom line, and whether it&apos;s worth reading. No
          abstract, or rather not look it up? Upload or drop the PDF instead; it stays private to you.
        </p>
      )}
    </form>
  );
}
