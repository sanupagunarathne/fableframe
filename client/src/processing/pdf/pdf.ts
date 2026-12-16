/**
 * PDF importer built on PDF.js: extracts text where the PDF has a text layer,
 * falls back to local OCR for scanned (image-only) or legacy-font pages, and
 * rebuilds chapters from the PDF outline or detected headings.
 */
import * as pdfjs from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { Block, BookLanguage, Chapter } from '@shared/book.ts';
import { blockText, detectLanguage } from '@shared/book.ts';
import { db } from '../../db/db.ts';
import type { ImportedBook } from '../epub.ts';
import { createOcrWorker, ocrPage, preprocess, type OcrLang } from '../ocr/ocr.ts';
import { fixVisualOrder, looksLikeLegacySinhalaFont, repairSinhala } from '../sinhala.ts';
import {
  documentMetrics,
  itemsToLines,
  linesToBlocks,
  mergeAcrossPages,
  stripRunningLines,
  type PageLines,
  type TextItem,
} from './layout.ts';

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

export interface PdfImportOptions {
  /** Expected main language; decides the OCR model and legacy-font checks. */
  language: 'si' | 'en' | 'mixed';
  ocr: 'auto' | 'always' | 'never';
  fileHash: string;
  signal?: AbortSignal;
  onProgress?: (p: number, msg: string) => void;
}

export async function openPdf(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  // PDF.js transfers the buffer to its worker, so give it a copy.
  return pdfjs.getDocument({ data: data.slice(0) }).promise;
}

/** Renders a page to a canvas at roughly `targetWidth` pixels wide. */
export async function renderPage(
  pdf: PDFDocumentProxy,
  pageIndex: number,
  targetWidth: number,
): Promise<HTMLCanvasElement> {
  const page = await pdf.getPage(pageIndex + 1);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(4, targetWidth / base.width) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  await page.render({ canvas, viewport }).promise;
  page.cleanup();
  return canvas;
}

/** True when Sinhala text contains glyphs PDF.js could not map to Unicode. */
export function hasUnmappedSinhala(text: string): boolean {
  const sinhala = text.match(/[\u0D80-\u0DFF]/g)?.length ?? 0;
  // eslint-disable-next-line no-control-regex -- U+0000 marks glyphs without a Unicode mapping
  return sinhala >= 20 && /[\u0000\uFFFD]/.test(text);
}

const checkAbort = (signal?: AbortSignal) => {
  if (signal?.aborted) throw new DOMException('Import cancelled', 'AbortError');
};

export async function importPdf(data: ArrayBuffer, opts: PdfImportOptions): Promise<ImportedBook> {
  const { onProgress, signal } = opts;
  const pdf = await openPdf(data);
  const n = pdf.numPages;
  const warnings: string[] = [];

  // 1. Text layer extraction.
  const pages: PageLines[] = [];
  const needsOcr: number[] = [];
  let legacyPages = 0;
  let lossyPages = 0;
  for (let i = 0; i < n; i++) {
    checkAbort(signal);
    onProgress?.((i / n) * 0.3, `Extracting text: page ${i + 1} of ${n}`);
    const page = await pdf.getPage(i + 1);
    const vp = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items: TextItem[] = [];
    for (const it of content.items) {
      if (!('str' in it)) continue;
      const [a, b, , , e, f] = it.transform as number[];
      items.push({
        str: it.str,
        x: e!,
        y: f!,
        width: it.width,
        size: Math.hypot(a!, b!) || it.height,
        hasEOL: it.hasEOL,
      });
    }
    const lines = itemsToLines(items);
    const text = lines.map((l) => l.text).join(' ');
    const legacy = opts.language !== 'en' && looksLikeLegacySinhalaFont(text);
    if (legacy) legacyPages++;
    // Sinhala conjunct/vowel ligatures often have no Unicode mapping in the PDF
    // (PDF.js returns U+0000): the letters are lost, so OCR is the only fix.
    const lossy = opts.language !== 'en' && hasUnmappedSinhala(text);
    if (lossy) lossyPages++;
    if (
      opts.ocr === 'always' ||
      (opts.ocr === 'auto' && (text.replace(/\s/g, '').length < 25 || legacy || lossy))
    )
      needsOcr.push(i);
    pages.push({ page: i, width: vp.width, height: vp.height, lines });
    page.cleanup();
  }
  if (legacyPages)
    warnings.push(
      `${legacyPages} page(s) appear to use a legacy (non-Unicode) Sinhala font; ${opts.ocr === 'never' ? 'their text will be garbled' : 'OCR was used instead'}.`,
    );

  if (lossyPages)
    warnings.push(
      `${lossyPages} page(s) have Sinhala letters missing from the PDF's text layer (unmapped ligature glyphs); ${opts.ocr === 'never' ? 'missing letters are shown as �' : 'OCR was used for them'}.`,
    );

  // 2. Paragraph reconstruction for text pages.
  const cleaned = stripRunningLines(pages);
  const metrics = documentMetrics(cleaned.filter((p) => !needsOcr.includes(p.page)));
  const pageBlocks: Block[][] = cleaned.map((p) =>
    needsOcr.includes(p.page) ? [] : linesToBlocks(p, metrics),
  );

  // Repair visual-order Sinhala text if the whole document shows it.
  const allText = pageBlocks.flat().map(blockText).join(' ');
  if (repairSinhala(allText).repaired) {
    warnings.push('Sinhala vowel signs were stored in visual order in this PDF and have been reordered.');
    for (const blocks of pageBlocks)
      for (const b of blocks) {
        if (b.type === 'paragraph') b.inlines = b.inlines.map((r) => ({ ...r, t: fixVisualOrder(r.t) }));
        if (b.type === 'heading') b.text = fixVisualOrder(b.text);
      }
  }

  // 3. OCR fallback (cached per file + page so it never runs twice).
  let confSum = 0;
  if (needsOcr.length) {
    const lang: OcrLang = opts.language === 'en' ? 'eng' : opts.language === 'si' ? 'sin' : 'sin+eng';
    let worker: Awaited<ReturnType<typeof createOcrWorker>> | null = null;
    try {
      for (const [k, i] of needsOcr.entries()) {
        checkAbort(signal);
        const base = 0.3 + (k / needsOcr.length) * 0.65;
        const cachedRow = await db.ocrCache.get([opts.fileHash, i, lang] as unknown as string);
        if (cachedRow) {
          pageBlocks[i] = cachedRow.blocks;
          confSum += cachedRow.confidence;
          continue;
        }
        onProgress?.(base, `OCR (${lang}): page ${i + 1} — ${k + 1} of ${needsOcr.length}`);
        worker ??= await createOcrWorker(lang, (p) =>
          onProgress?.(
            base + (p * 0.65) / needsOcr.length,
            `OCR (${lang}): page ${i + 1} — ${k + 1} of ${needsOcr.length}`,
          ),
        );
        const canvas = preprocess(await renderPage(pdf, i, 2000));
        const abort = () => worker?.terminate();
        signal?.addEventListener('abort', abort, { once: true });
        const result = await ocrPage(worker, canvas, i);
        signal?.removeEventListener('abort', abort);
        pageBlocks[i] = result.blocks;
        confSum += result.confidence;
        await db.ocrCache.put({ fileHash: opts.fileHash, page: i, lang, ...result });
      }
    } finally {
      await worker?.terminate().catch(() => {});
    }
  }
  checkAbort(signal);
  onProgress?.(0.96, 'Building chapters');

  const meanConfidence = needsOcr.length ? Math.round(confSum / needsOcr.length) : undefined;
  if (meanConfidence !== undefined && meanConfidence < 75)
    warnings.push(
      `OCR confidence is low (${meanConfidence}%). Use “Original page” view to compare with the scan.`,
    );

  const chapters = await buildChapters(pdf, mergeAcrossPages(pageBlocks));
  const meta = (await pdf.getMetadata().catch(() => null))?.info as Record<string, string> | undefined;
  const sample = pageBlocks.flat().slice(0, 200).map(blockText).join(' ');
  const detected = detectLanguage(sample);
  const language: BookLanguage =
    detected === 'und' ? (opts.language === 'mixed' ? 'mixed' : opts.language) : detected;
  const format = needsOcr.length === 0 ? 'pdf-text' : needsOcr.length === n ? 'pdf-ocr' : 'pdf-mixed';
  await pdf.loadingTask.destroy();

  return {
    record: {
      title: meta?.Title?.trim() || '',
      authors: meta?.Author ? [meta.Author.trim()] : [],
      language,
      format,
      chapterTitles: chapters.map((c) => c.title),
      originalPageCount: n,
      extraction: { method: format, meanConfidence, ocrPages: needsOcr.length, warnings },
    },
    chapters,
    assets: [],
  };
}

const PAGES_PER_SECTION = 16;

/** Chapters from the PDF outline when it exists, otherwise from big headings, otherwise fixed page ranges. */
async function buildChapters(pdf: PDFDocumentProxy, pageBlocks: Block[][]): Promise<Chapter[]> {
  const n = pageBlocks.length;
  const starts: { page: number; title: string }[] = [];
  try {
    const outline = (await pdf.getOutline()) ?? [];
    for (const item of outline) {
      const dest = typeof item.dest === 'string' ? await pdf.getDestination(item.dest) : item.dest;
      if (!dest?.[0]) continue;
      const page = await pdf.getPageIndex(dest[0] as Parameters<PDFDocumentProxy['getPageIndex']>[0]);
      starts.push({ page, title: item.title });
    }
  } catch {
    /* no usable outline */
  }
  const byPage = (s: typeof starts) =>
    s.sort((a, b) => a.page - b.page).filter((s, i, arr) => i === 0 || s.page !== arr[i - 1]!.page);

  if (starts.length >= 2) {
    const sorted = byPage(starts);
    if (sorted[0]!.page > 0) sorted.unshift({ page: 0, title: 'Front matter' });
    return sorted
      .map((s, i) => ({ title: s.title, blocks: pageBlocks.slice(s.page, sorted[i + 1]?.page ?? n).flat() }))
      .filter((c) => c.blocks.length);
  }

  // Level-1 headings as chapter starts, if there is a plausible number of them.
  const all = pageBlocks.flat();
  const headingIdx = all.flatMap((b, i) => (b.type === 'heading' && b.level === 1 ? [i] : []));
  if (headingIdx.length >= 2 && headingIdx.length <= Math.max(4, n / 2)) {
    if (headingIdx[0] !== 0) headingIdx.unshift(0);
    return headingIdx.map((start, i) => {
      const blocks = all.slice(start, headingIdx[i + 1] ?? all.length);
      const h = blocks.find((b) => b.type === 'heading');
      return { title: (h && blockText(h)) || 'Opening', blocks };
    });
  }

  const chapters: Chapter[] = [];
  for (let p = 0; p < n; p += PAGES_PER_SECTION) {
    const blocks = pageBlocks.slice(p, p + PAGES_PER_SECTION).flat();
    if (blocks.length)
      chapters.push({ title: `Pages ${p + 1}–${Math.min(n, p + PAGES_PER_SECTION)}`, blocks });
  }
  if (!chapters.length) throw new Error('No text could be extracted from this PDF');
  return chapters;
}
