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

export interface SearchResponse {
  query: string;
  results: MergedBook[];
  providers: ProviderStatus[];
}

export interface HtmlChaptersContent {
  kind: 'html-chapters';
  chapters: { title: string; html: string }[];
}
