import type { BookSummary, HtmlChaptersContent } from '../../../shared/providers.ts';

export interface SearchOptions {
  /** 'si', 'en' or 'all'. */
  lang: 'si' | 'en' | 'all';
  limit: number;
}

/** Content descriptor: either a downloadable file or already-structured chapters. */
export type ProviderContent =
  { kind: 'file'; url: string; allowedHosts: string[]; contentKind: 'epub' | 'pdf' } | HtmlChaptersContent;

/**
 * Every book source implements this interface. Adding a source means writing
 * one file like this and registering it in providers/index.ts.
 */
export interface BookProvider {
  id: string;
  name: string;
  languages: ('si' | 'en')[];
  /** Short description of what the provider can do, shown in the UI. */
  capabilities: string;
  search(query: string, opts: SearchOptions): Promise<BookSummary[]>;
  /** Only for results whose `readable` is 'in-app'. */
  getContent?(providerItemId: string): Promise<ProviderContent>;
}
