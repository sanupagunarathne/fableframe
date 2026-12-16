import type { BookSummary } from '../../../shared/providers.ts';
import { config } from '../config.ts';
import { fetchJson } from '../http.ts';
import type { BookProvider } from './types.ts';

interface Volume {
  id: string;
  volumeInfo: {
    title: string;
    subtitle?: string;
    authors?: string[];
    publishedDate?: string;
    description?: string;
    language?: string;
    categories?: string[];
    industryIdentifiers?: { type: string; identifier: string }[];
    imageLinks?: { thumbnail?: string };
    infoLink?: string;
  };
  accessInfo?: { viewability?: string; publicDomain?: boolean; webReaderLink?: string };
}

export const googleBooks: BookProvider = {
  id: 'googlebooks',
  name: 'Google Books',
  languages: ['si', 'en'],
  capabilities: 'Metadata, covers and previews (reading happens on Google Books)',
  async search(query, { lang, limit }) {
    const params = new URLSearchParams({
      q: query,
      maxResults: String(Math.min(limit, 40)),
      printType: 'books',
    });
    if (lang !== 'all') params.set('langRestrict', lang);
    if (config.googleBooksKey) params.set('key', config.googleBooksKey);
    const data = await fetchJson<{ items?: Volume[] }>(
      `https://www.googleapis.com/books/v1/volumes?${params}`,
    );
    return (data.items ?? []).map((v): BookSummary => {
      const i = v.volumeInfo;
      const fullView = v.accessInfo?.viewability === 'ALL_PAGES';
      return {
        provider: 'googlebooks',
        providerItemId: v.id,
        title: i.subtitle ? `${i.title}: ${i.subtitle}` : i.title,
        authors: i.authors ?? [],
        language: i.language === 'si' ? 'si' : i.language === 'en' ? 'en' : 'other',
        year: i.publishedDate?.slice(0, 4),
        description: i.description?.slice(0, 600),
        isbns: i.industryIdentifiers?.filter((x) => x.type.startsWith('ISBN')).map((x) => x.identifier),
        subjects: i.categories,
        coverUrl: i.imageLinks?.thumbnail?.replace(/^http:/, 'https:'),
        readable: fullView ? 'external' : 'none',
        externalUrl: (fullView && v.accessInfo?.webReaderLink) || i.infoLink,
        license: v.accessInfo?.publicDomain ? 'Public domain (per Google Books)' : undefined,
        attribution: 'Google Books',
      };
    });
  },
};
