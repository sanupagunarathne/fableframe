import type {
  BookDetails,
  BookSummary,
  HtmlChaptersContent,
  SearchField,
} from '../../../shared/providers.ts';

export interface SearchOptions {
  /** 'si', 'en' or 'all'. */
  lang: 'si' | 'en' | 'all';
  limit: number;
  /** Field to search; providers that cannot search a field return no results for it. */
  field: SearchField;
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
  /**
   * True when the provider lists Sinhala books under romanized titles: Sinhala
   * script queries are then also sent in romanized form.
   */
  romanizedMetadata?: boolean;
  search(query: string, opts: SearchOptions): Promise<BookSummary[]>;
  /** Only for results whose `readable` is 'in-app'. */
  getContent?(providerItemId: string): Promise<ProviderContent>;
  /** Extra metadata for the detail view. */
  getDetails?(providerItemId: string): Promise<BookDetails>;
}
