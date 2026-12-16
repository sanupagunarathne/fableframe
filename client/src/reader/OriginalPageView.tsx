import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { db } from '../db/db.ts';
import { openPdf, renderPage } from '../processing/pdf/pdf.ts';

/** Shows the original PDF page (for scans, OCR checks and layout-heavy pages). */
export function OriginalPageView({
  bookId,
  page,
  pageCount,
  onClose,
}: {
  bookId: string;
  page: number;
  pageCount: number;
  onClose: () => void;
}) {
  const [current, setCurrent] = useState(page);
  const [error, setError] = useState<string | null>(null);
  const pdfRef = useRef<PDFDocumentProxy | null>(null);
  const holder = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (!pdfRef.current) {
          const row = await db.files.get(bookId);
          if (!row) throw new Error('The original file was not kept for this book.');
          pdfRef.current = await openPdf(await row.blob.arrayBuffer());
        }
        const width = Math.min(1000, window.innerWidth - 80) * (window.devicePixelRatio || 1);
        const canvas = await renderPage(pdfRef.current, current, width);
        if (cancelled || !holder.current) return;
        canvas.style.width = '100%';
        canvas.style.height = 'auto';
        canvas.className = 'rounded shadow-2xl';
        holder.current.replaceChildren(canvas);
      } catch (err) {
        setError((err as Error).message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [bookId, current]);

  useEffect(() => () => void pdfRef.current?.loadingTask.destroy(), []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Original page"
      className="fixed inset-0 z-40 flex flex-col items-center overflow-auto bg-black/85 p-6"
    >
      <div className="mb-3 flex w-full max-w-[1000px] items-center gap-3 text-sm text-white">
        <span className="font-medium">
          Original page {current + 1} of {pageCount}
        </span>
        <button className="ff-btn" disabled={current === 0} onClick={() => setCurrent((c) => c - 1)}>
          ← Previous
        </button>
        <button
          className="ff-btn"
          disabled={current >= pageCount - 1}
          onClick={() => setCurrent((c) => c + 1)}
        >
          Next →
        </button>
        <button className="ff-btn ml-auto" onClick={onClose}>
          Close ✕
        </button>
      </div>
      {error ? (
        <p className="text-red-200">{error}</p>
      ) : (
        <div ref={holder} className="w-full max-w-[1000px]" />
      )}
    </div>
  );
}
