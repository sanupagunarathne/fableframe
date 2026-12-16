import type { BookSummary } from '../../../shared/providers.ts';
import { fetchJson } from '../http.ts';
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
  async search(query, { lang, limit }) {
    const fields = 'key,title,author_name,first_publish_year,isbn,language,cover_i,ebook_access,subject';
    const langParam = lang === 'si' ? '&language=sin' : lang === 'en' ? '&language=eng' : '';
    const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}${langParam}&fields=${fields}&limit=${limit}`;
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
};
