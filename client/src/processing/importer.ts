/**
 * Import orchestrator: takes a personal file or a remotely retrieved book,
 * runs the right processing engine, and stores the standardized book locally.
 */
import type { BookOrigin, BookRecord, Chapter } from '@shared/book.ts';
import { blockText } from '@shared/book.ts';
import type { BookSummary, HtmlChaptersContent } from '@shared/providers.ts';
import { db, saveBook } from '../db/db.ts';
import { importEpub, type ImportedBook } from './epub.ts';
import { htmlToBlocks, parseHtml } from './htmlToBlocks.ts';
import { importPdf, type PdfImportOptions } from './pdf/pdf.ts';

export type Progress = (p: number, msg: string) => void;

export async function sha256(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 32);
}

export function detectFileKind(file: File, head: Uint8Array): 'pdf' | 'epub' | null {
  if (head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46) return 'pdf'; // %PDF
  if (head[0] === 0x50 && head[1] === 0x4b)
    return /\.epub$/i.test(file.name) || file.type === 'application/epub+zip' ? 'epub' : 'epub';
  return null;
}

export interface FileImportOptions {
  language: PdfImportOptions['language'];
  ocr: PdfImportOptions['ocr'];
  keepOriginal: boolean;
  signal?: AbortSignal;
  onProgress?: Progress;
}

export const MAX_IMPORT_BYTES = 400 * 1024 * 1024;

/** Imports a personal PDF or EPUB. Returns the processed book (not yet saved). */
export async function processFile(
  file: File,
  opts: FileImportOptions,
): Promise<{ id: string; imported: ImportedBook; data: ArrayBuffer; kind: 'pdf' | 'epub' }> {
  if (file.size > MAX_IMPORT_BYTES) throw new Error('File is larger than 400 MB');
  const data = await file.arrayBuffer();
  const kind = detectFileKind(file, new Uint8Array(data.slice(0, 4)));
  if (!kind) throw new Error('Unsupported file: please choose a PDF or EPUB');
  const hash = await sha256(data);
  const id = `import:${hash}`;
  opts.onProgress?.(0, 'Opening file');
  const imported =
    kind === 'epub'
      ? await importEpub(data, id, opts.onProgress)
      : await importPdf(data, {
          language: opts.language,
          ocr: opts.ocr,
          fileHash: hash,
          signal: opts.signal,
          onProgress: opts.onProgress,
        });
  imported.record.title ||= file.name.replace(/\.(pdf|epub)$/i, '');
  return { id, imported, data, kind };
}

export async function storeImported(
  id: string,
  imported: ImportedBook,
  original?: { name: string; blob: Blob },
  origin?: BookOrigin,
): Promise<BookRecord> {
  const existing = await db.books.get(id);
  const record: BookRecord = {
    ...imported.record,
    id,
    origin,
    hasOriginalFile: !!original,
    addedAt: existing?.addedAt ?? Date.now(),
  };
  await saveBook(record, imported.chapters, imported.assets, original);
  return record;
}

/** Converts MediaWiki-style HTML chapters (e.g. Sinhala Wikibooks) into a book. */
export function chaptersFromHtml(content: HtmlChaptersContent): Chapter[] {
  return content.chapters
    .map((c) => ({ title: c.title, blocks: htmlToBlocks(parseHtml(c.html)).blocks }))
    .filter((c) => c.blocks.some((b) => blockText(b).trim()));
}

/** Retrieves a book from a provider through the local backend and stores it. */
export async function retrieveRemoteBook(
  summary: BookSummary,
  onProgress?: Progress,
  signal?: AbortSignal,
): Promise<BookRecord> {
  const id = `${summary.provider}:${summary.providerItemId}`;
  const existing = await db.books.get(id);
  if (existing) return existing;
  onProgress?.(0.05, `Retrieving from ${summary.attribution ?? summary.provider}…`);
  const res = await fetch(
    `/api/books/${encodeURIComponent(summary.provider)}/content?id=${encodeURIComponent(summary.providerItemId)}`,
    { signal },
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error ?? `HTTP ${res.status}`);
  }
  const origin: BookOrigin = {
    provider: summary.provider,
    providerItemId: summary.providerItemId,
    url: summary.externalUrl,
    license: summary.license,
    attribution: summary.attribution,
  };
  const type = res.headers.get('content-type') ?? '';
  let imported: ImportedBook;
  let original: { name: string; blob: Blob } | undefined;
  if (type.includes('json')) {
    const chapters = chaptersFromHtml(await res.json());
    imported = {
      record: {
        title: summary.title,
        authors: summary.authors,
        language: summary.language === 'si' ? 'si' : 'en',
        format: 'html',
        chapterTitles: chapters.map((c) => c.title),
        extraction: { method: 'html', warnings: [] },
      },
      chapters,
      assets: [],
    };
  } else {
    onProgress?.(0.2, 'Downloading…');
    const data = await res.arrayBuffer();
    const kind = res.headers.get('x-content-kind') === 'pdf' ? 'pdf' : 'epub';
    imported =
      kind === 'epub'
        ? await importEpub(data, id, (p, m) => onProgress?.(0.3 + p * 0.7, m))
        : await importPdf(data, {
            language: summary.language === 'si' ? 'si' : 'en',
            ocr: 'auto',
            fileHash: await sha256(data),
            signal,
            onProgress: (p, m) => onProgress?.(0.3 + p * 0.7, m),
          });
    if (kind === 'pdf')
      original = {
        name: `${summary.providerItemId}.pdf`,
        blob: new Blob([data], { type: 'application/pdf' }),
      };
  }
  imported.record.title =
    imported.record.title && imported.record.title !== 'Untitled' ? imported.record.title : summary.title;
  if (!imported.record.authors.length) imported.record.authors = summary.authors;
  imported.record.cover ??= summary.coverUrl;
  return storeImported(id, imported, original, origin);
}
