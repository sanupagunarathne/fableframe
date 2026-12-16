import type { BookSummary } from '../../../shared/providers.ts';
import { fetchJson, ProviderError } from '../http.ts';
import type { BookProvider } from './types.ts';

interface OLDoc {
  key: string;
  title: string;
  author_name?: string[];
  first_publish_year?: number;
  isbn?: string[];
  language?: string[];
  cover_i?: number;
  ebook_access?: 'no_ebook' | 'unclassified' | 'printdisabled' | 'borrowable' | 'public';
  subject?: string[];
}

export const openLibrary: BookProvider = {
  id: 'openlibrary',
  name: 'Open Library',
  languages: ['si', 'en'],
  capabilities: 'Book metadata, ISBNs, editions and covers (discovery only)',
  romanizedMetadata: true,
  async search(query, { lang, limit, field }) {
    const fields = 'key,title,author_name,first_publish_year,isbn,language,cover_i,ebook_access,subject';
    const langParam = lang === 'si' ? '&language=sin' : lang === 'en' ? '&language=eng' : '';
    const param = field === 'any' ? 'q' : field; // Open Library has title=, author=, subject=, isbn=
    const value = field === 'isbn' ? query.replace(/[\s-]/g, '') : query;
    const url = `https://openlibrary.org/search.json?${param}=${encodeURIComponent(value)}${langParam}&fields=${fields}&limit=${limit}`;
    const data = await fetchJson<{ docs: OLDoc[] }>(url, { timeoutMs: 20000 });
    return data.docs.map((d): BookSummary => {
      // Works list many languages (all editions); use the requested one when filtering.
      const language =
        lang !== 'all'
          ? lang
          : d.language?.length === 1 && d.language[0] === 'sin'
            ? 'si'
            : d.language?.includes('eng')
              ? 'en'
              : 'und';
      return {
        provider: 'openlibrary',
        providerItemId: d.key,
        title: d.title,
        authors: d.author_name ?? [],
        language,
        year: d.first_publish_year ? String(d.first_publish_year) : undefined,
        isbns: d.isbn?.slice(0, 3),
        coverUrl: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : undefined,
        subjects: d.subject?.slice(0, 6),
        readable: d.ebook_access === 'public' ? 'external' : 'none',
        externalUrl: `https://openlibrary.org${d.key}`,
        attribution: 'Open Library',
      };
    });
  },
  async getDetails(id) {
    if (!/^\/works\/OL\d+W$/.test(id)) throw new ProviderError('Invalid Open Library work id', 400);
    const [work, editions] = await Promise.all([
      fetchJson<{
        description?: string | { value: string };
        subjects?: string[];
      }>(`https://openlibrary.org${id}.json`),
      fetchJson<{
        size?: number;
        entries?: {
          publishers?: string[];
          publish_date?: string;
          number_of_pages?: number;
          isbn_13?: string[];
          isbn_10?: string[];
          translated_from?: unknown[];
          contributions?: string[];
        }[];
      }>(`https://openlibrary.org${id}/editions.json?limit=20`).catch(() => ({
        size: undefined,
        entries: [],
      })),
    ]);
    const eds = editions.entries ?? [];
    const uniq = (xs: (string | undefined)[]) => [...new Set(xs.filter((x): x is string => !!x))];
    const description = typeof work.description === 'string' ? work.description : work.description?.value;
    return {
      description: description?.slice(0, 2000),
      subjects: work.subjects?.slice(0, 12),
      publishers: uniq(eds.flatMap((e) => e.publishers ?? [])).slice(0, 5),
      publishDate: eds.find((e) => e.publish_date)?.publish_date,
      pages: eds.find((e) => e.number_of_pages)?.number_of_pages,
      isbns: uniq(eds.flatMap((e) => [...(e.isbn_13 ?? []), ...(e.isbn_10 ?? [])])).slice(0, 6),
      // "Translated by …" appears in contributions on some editions.
      translators: uniq(
        eds.flatMap((e) => e.contributions ?? []).map((c) => c.match(/^(.*?)\s*\(Translator\)$/i)?.[1]),
      ),
      editionCount: editions.size,
    };
  },
};
