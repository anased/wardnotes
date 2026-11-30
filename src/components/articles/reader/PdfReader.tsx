'use client';

// The PDF itself, page by page, with highlights drawn under the text. Loaded with
// next/dynamic (ssr: false): pdf.js only runs in the browser.
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
import 'react-pdf/dist/Page/TextLayer.css';
import Spinner from '@/components/ui/Spinner';
import { rangeForQuote, rectsForRange } from '@/lib/articles/textMatch';
import type { Annotation, HighlightRect } from '@/lib/articles/types';
import { colorFor } from './colors';

// Must be set in the module that renders react-pdf components (see react-pdf's README).
pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();

export interface TextSelection {
  page: number;
  quote: string;
  rects: HighlightRect[];
  /** Where to show the selection toolbar, in viewport coordinates. */
  anchor: { x: number; y: number };
}

export interface PdfReaderHandle {
  scrollToAnnotation: (a: Annotation) => void;
}

interface PdfReaderProps {
  url: string;
  annotations: Annotation[];
  activeId: string | null;
  initialPage: number;
  onLoad: (numPages: number) => void;
  onPageChange: (page: number) => void;
  onSelection: (selection: TextSelection | null) => void;
  /** An AI highlight was found on its page: its boxes, to draw now and save. */
  onPlaced: (id: string, rects: HighlightRect[]) => void;
  onAnnotationClick: (id: string) => void;
  /** Text selected but not yet acted on: drawn on the page so it stays visible while the toolbar is open. */
  pending?: { page: number; rects: HighlightRect[] } | null;
}

const MAX_WIDTH = 900;

const PdfReader = forwardRef<PdfReaderHandle, PdfReaderProps>(function PdfReader(
  { url, annotations, activeId, initialPage, onLoad, onPageChange, onSelection, onPlaced, onAnnotationClick, pending },
  ref
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef(new Map<number, HTMLDivElement>());
  const [numPages, setNumPages] = useState(0);
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [currentPage, setCurrentPage] = useState(initialPage);
  const scrolledToStart = useRef(false);
  const placed = useRef(new Set<string>());

  // Fit the page to the column.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.min(el.clientWidth, MAX_WIDTH)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Track the page most in view.
  useEffect(() => {
    if (!numPages) return;
    const ratios = new Map<number, number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) ratios.set(Number((e.target as HTMLElement).dataset.page), e.intersectionRatio);
        let best = 0;
        let bestRatio = 0;
        ratios.forEach((r, p) => {
          if (r > bestRatio) {
            bestRatio = r;
            best = p;
          }
        });
        if (best) {
          setCurrentPage(best);
          onPageChange(best);
        }
      },
      { threshold: [0, 0.25, 0.5, 0.75, 1] }
    );
    pageRefs.current.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [numPages, onPageChange]);

  const scrollToPage = useCallback((page: number, y = 0) => {
    const el = pageRefs.current.get(page);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY + y * el.clientHeight - 120;
    window.scrollTo({ top, behavior: 'smooth' });
  }, []);

  useImperativeHandle(ref, () => ({
    scrollToAnnotation: (a) => scrollToPage(a.page, a.rects[0]?.y ?? 0),
  }));

  /** Places AI highlights that have no boxes yet once their page's text is on screen. */
  const placeHighlights = useCallback(
    (page: number) => {
      const pageEl = pageRefs.current.get(page)?.querySelector<HTMLElement>('.react-pdf__Page');
      const layer = pageEl?.querySelector('.textLayer');
      if (!pageEl || !layer) return;
      for (const a of annotations) {
        if (a.page !== page || a.rects.length > 0 || placed.current.has(a.id)) continue;
        const range = rangeForQuote(layer, a.quote);
        const rects = range ? rectsForRange(range, pageEl) : [];
        if (rects.length) {
          placed.current.add(a.id);
          onPlaced(a.id, rects);
        }
      }
    },
    [annotations, onPlaced]
  );

  // New AI highlights arrive after the pages have rendered: place them on rendered pages.
  useEffect(() => {
    pageRefs.current.forEach((_, page) => placeHighlights(page));
  }, [placeHighlights]);

  /** Turns a text selection inside one page into a TextSelection for the toolbar. */
  const handlePointerUp = useCallback(() => {
    // Let the browser finish updating the selection first.
    setTimeout(() => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return onSelection(null);
      const range = sel.getRangeAt(0);
      const startPage = (range.startContainer.parentElement?.closest('[data-page]') as HTMLElement | null)?.dataset.page;
      const endPage = (range.endContainer.parentElement?.closest('[data-page]') as HTMLElement | null)?.dataset.page;
      if (!startPage || startPage !== endPage) return onSelection(null);
      const quote = sel.toString().replace(/\s+/g, ' ').trim();
      if (quote.length < 3) return onSelection(null);
      const page = Number(startPage);
      const pageEl = pageRefs.current.get(page)?.querySelector('.react-pdf__Page');
      if (!pageEl) return onSelection(null);
      const rects = rectsForRange(range, pageEl);
      const boxes = range.getClientRects();
      const last = boxes[boxes.length - 1];
      onSelection({ page, quote, rects, anchor: { x: last ? last.right : 0, y: last ? last.bottom : 0 } });
    }, 0);
  }, [onSelection]);

  const pageWidth = Math.round(width * zoom);

  return (
    <div className="wn-reader">
      <div className="sticky top-16 z-10 flex items-center justify-between gap-3 px-3 py-2 mb-3 text-sm bg-white border border-gray-200 rounded-lg shadow-sm dark:bg-gray-800 dark:border-gray-700">
        <span className="text-gray-700 dark:text-gray-300" aria-live="polite">
          {numPages ? `Page ${currentPage} of ${numPages}` : 'Loading…'}
        </span>
        <span className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.6, Math.round((z - 0.1) * 10) / 10))}
            className="w-8 h-8 rounded-md hover:bg-gray-100 dark:hover:bg-gray-700"
            aria-label="Zoom out"
          >
            −
          </button>
          <span className="w-12 text-center text-gray-600 dark:text-gray-400">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2, Math.round((z + 0.1) * 10) / 10))}
            className="w-8 h-8 rounded-md hover:bg-gray-100 dark:hover:bg-gray-700"
            aria-label="Zoom in"
          >
            +
          </button>
        </span>
      </div>

      <div ref={containerRef} className="overflow-x-auto" onMouseUp={handlePointerUp} onTouchEnd={handlePointerUp}>
        <Document
          file={url}
          onLoadSuccess={(pdf) => {
            setNumPages(pdf.numPages);
            onLoad(pdf.numPages);
          }}
          loading={
            <div className="flex items-center justify-center h-64">
              <Spinner size="md" color="primary" />
            </div>
          }
          error={<p className="p-4 text-red-700 dark:text-red-400">Couldn&apos;t open the PDF. Reload the page to try again.</p>}
        >
          {width > 0 &&
            Array.from({ length: numPages }, (_, i) => i + 1).map((page) => (
              <div
                key={page}
                data-page={page}
                ref={(el) => {
                  if (el) pageRefs.current.set(page, el);
                  else pageRefs.current.delete(page);
                }}
                className="mx-auto mb-4 shadow-md w-fit"
              >
                <Page
                  pageNumber={page}
                  width={pageWidth}
                  renderAnnotationLayer={false}
                  onRenderTextLayerSuccess={() => {
                    // pdf.js can still be filling the text layer: try now and once more shortly after.
                    placeHighlights(page);
                    setTimeout(() => placeHighlights(page), 400);
                    if (!scrolledToStart.current && page === initialPage && initialPage > 1) {
                      scrolledToStart.current = true;
                      scrollToPage(initialPage);
                    }
                  }}
                >
                  <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 1 }} aria-hidden="true">
                    {annotations
                      .filter((a) => a.page === page)
                      .flatMap((a) =>
                        a.rects.map((r, j) => (
                          <span
                            key={`${a.id}-${j}`}
                            className={`absolute rounded-sm ${a.id === activeId ? 'ring-2 ring-primary-600' : ''}`}
                            style={{
                              left: `${r.x * 100}%`,
                              top: `${r.y * 100}%`,
                              width: `${r.w * 100}%`,
                              height: `${r.h * 100}%`,
                              background: colorFor(a).fill,
                              mixBlendMode: 'multiply',
                            }}
                          />
                        ))
                      )}
                    {pending?.page === page &&
                      pending.rects.map((r, j) => (
                        <span
                          key={`pending-${j}`}
                          data-testid="pending-selection"
                          className="absolute rounded-sm"
                          style={{
                            left: `${r.x * 100}%`,
                            top: `${r.y * 100}%`,
                            width: `${r.w * 100}%`,
                            height: `${r.h * 100}%`,
                            background: 'rgba(59, 130, 246, 0.32)',
                            mixBlendMode: 'multiply',
                          }}
                        />
                      ))}
                  </div>
                  {/* Clickable markers in the margin open each annotation in the side panel. */}
                  <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 3 }}>
                    {annotations
                      .filter((a) => a.page === page && a.rects.length > 0)
                      .map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => onAnnotationClick(a.id)}
                          title={a.note ?? a.question ?? a.quote}
                          aria-label={`Open annotation on page ${page}`}
                          className="absolute w-2.5 h-2.5 -translate-x-[160%] translate-y-[30%] rounded-full pointer-events-auto ring-2 ring-white dark:ring-gray-800"
                          style={{
                            left: `${Math.max(0.012, a.rects[0].x) * 100}%`,
                            top: `${a.rects[0].y * 100}%`,
                            background: colorFor(a).fill.replace(/[\d.]+\)$/, '0.95)'),
                          }}
                        />
                      ))}
                  </div>
                </Page>
              </div>
            ))}
        </Document>
      </div>
    </div>
  );
});

export default PdfReader;
