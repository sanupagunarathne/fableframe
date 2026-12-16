/** Types shared by the backend provider engine and the frontend. */

export type ReadableStatus =
  /** Content can be retrieved and opened inside Fableframe. */
  | 'in-app'
  /** Only readable on the provider's own website. */
  | 'external'
  /** Metadata only; no known readable copy. */
  | 'none';

export type ContentKind = 'epub' | 'pdf' | 'html-chapters';

export interface BookSummary {
  provider: string;
  providerItemId: string;
  title: string;
  authors: string[];
  language: 'si' | 'en' | 'other' | 'und';
  coverUrl?: string;
  description?: string;
  year?: string;
  isbns?: string[];
  subjects?: string[];
  readable: ReadableStatus;
  contentKind?: ContentKind;
  externalUrl?: string;
  license?: string;
  attribution?: string;
}

/** A search result after duplicate merging: one work, possibly several sources. */
export interface MergedBook {
  key: string;
  primary: BookSummary;
  sources: BookSummary[];
}

export interface ProviderStatus {
  provider: string;
  name: string;
  ok: boolean;
  count: number;
  error?: string;
  /** True when served from the local cache. */
  cached?: boolean;
}

/** Which metadata field a search targets. 'any' searches title, author and subject together. */
export type SearchField = 'any' | 'title' | 'author' | 'subject' | 'isbn';

/** Treats input made of 10 or 13 digits (dashes/spaces allowed, X check digit) as an ISBN. */
export function looksLikeIsbn(q: string): boolean {
  const d = q.replace(/[\s-]/g, '');
  return /^(\d{9}[\dX]|\d{13})$/i.test(d);
}

/**
 * Extra metadata fetched when a book's detail view opens. Every field is
 * optional: missing information is left out, never invented.
 */
export interface BookDetails {
  description?: string;
  originalTitle?: string;
  translators?: string[];
  publishers?: string[];
  publishDate?: string;
  pages?: number;
  subjects?: string[];
  isbns?: string[];
  editionCount?: number;
  /** File formats offered by the source, e.g. ["PDF", "EPUB"]. */
  formats?: string[];
  /** Access restriction noted by the source, e.g. "Lending library only". */
  access?: string;
  /** Number of chapters, for chapter-based sources. */
  chapters?: number;
  /** Set when the source could not be asked for details (the search result is still valid). */
  unavailable?: string;
}

export interface SearchResponse {
  query: string;
  field?: SearchField;
  /** Extra queries that were run, e.g. romanized forms of a Sinhala query. */
  variants?: string[];
  results: MergedBook[];
  providers: ProviderStatus[];
}

export interface HtmlChaptersContent {
  kind: 'html-chapters';
  chapters: { title: string; html: string }[];
}
