/**
 * Standardized book model.
 *
 * Every content source (EPUB, text PDF, OCR'd scan, MediaWiki page, online
 * story) is converted into this one structure, so the reader never needs to
 * know where a book came from.
 */

export type BookLanguage = 'si' | 'en' | 'mixed' | 'und';

/** A run of inline text with optional emphasis. Stored as data, never as HTML. */
export interface Inline {
  t: string;
  b?: true;
  i?: true;
}

/** Where a block came from in the original document (for "original page" view). */
export interface SourceRef {
  /** 0-based page index in the original PDF. */
  page?: number;
}

export type Block =
  | { type: 'heading'; level: 1 | 2 | 3; text: string; lang?: BookLanguage; src?: SourceRef }
  | {
      type: 'paragraph';
      inlines: Inline[];
      lang?: BookLanguage;
      src?: SourceRef;
      /** OCR confidence 0..100 when the text came from OCR. */
      confidence?: number;
      /** Rendering hint: centered (poetry, verse, epigraphs). */
      align?: 'center';
    }
  | { type: 'image'; asset: string; alt?: string; src?: SourceRef }
  | { type: 'break' };

export interface Chapter {
  title: string;
  blocks: Block[];
}

export type BookFormat = 'epub' | 'pdf-text' | 'pdf-ocr' | 'pdf-mixed' | 'html' | 'text';

export interface ExtractionReport {
  method: BookFormat;
  /** Mean OCR confidence when OCR was used. */
  meanConfidence?: number;
  /** Number of original pages that needed OCR. */
  ocrPages?: number;
  warnings: string[];
}

/** Where a remotely retrieved book came from; used for attribution. */
export interface BookOrigin {
  provider: string;
  providerItemId: string;
  url?: string;
  license?: string;
  attribution?: string;
}

/** Book metadata stored in the local library. Chapter contents are stored separately. */
export interface BookRecord {
  id: string;
  title: string;
  originalTitle?: string;
  authors: string[];
  translators?: string[];
  language: BookLanguage;
  description?: string;
  /** Asset key or remote URL. */
  cover?: string;
  format: BookFormat;
  chapterTitles: string[];
  /** Number of pages in the original PDF, when applicable. */
  originalPageCount?: number;
  /** True when the original file is kept locally (enables original-page view). */
  hasOriginalFile: boolean;
  origin?: BookOrigin;
  extraction?: ExtractionReport;
  addedAt: number;
  lastOpenedAt?: number;
}

/**
 * A stable reading position that does not depend on font size or screen size:
 * chapter index, block index within the chapter and character offset within
 * the block's text.
 */
export interface ReadingLocation {
  chapter: number;
  block: number;
  offset: number;
}

export function compareLocations(a: ReadingLocation, b: ReadingLocation): number {
  return a.chapter - b.chapter || a.block - b.block || a.offset - b.offset;
}

/** Plain text of a block (used for search, splitting and character offsets). */
export function blockText(block: Block): string {
  switch (block.type) {
    case 'heading':
      return block.text;
    case 'paragraph':
      return block.inlines.map((r) => r.t).join('');
    default:
      return '';
  }
}

const SINHALA = /[඀-෿]/g;
const LATIN = /[A-Za-z]/g;

/** Rough language detection based on script, sufficient for si/en. */
export function detectLanguage(text: string): BookLanguage {
  const si = text.match(SINHALA)?.length ?? 0;
  const la = text.match(LATIN)?.length ?? 0;
  if (si + la < 3) return 'und';
  // Short snippets: decide by script only when it is unambiguous.
  if (si + la < 20) return la === 0 ? 'si' : si === 0 ? 'en' : 'und';
  if (si / (si + la) > 0.8) return 'si';
  if (la / (si + la) > 0.8) return 'en';
  return 'mixed';
}

/** Share of letters that are Sinhala, 0..1. */
export function sinhalaRatio(text: string): number {
  const si = text.match(SINHALA)?.length ?? 0;
  const la = text.match(LATIN)?.length ?? 0;
  return si + la === 0 ? 0 : si / (si + la);
}
