import type { BookSummary } from '../../../shared/providers.ts';
import { config } from '../config.ts';
import { fetchJson } from '../http.ts';
import type { BookProvider } from './types.ts';

interface GutendexBook {
  id: number;
  title: string;
  authors: { name: string; birth_year: number | null; death_year: number | null }[];
  translators: { name: string }[];
  subjects: string[];
  languages: string[];
  copyright: boolean | null;
  formats: Record<string, string>;
}

const BASE = 'https://gutendex.com/books/';

/**
 * Project Gutenberg is public domain in the USA. Sri Lanka protects works for
 * the author's life + 70 years (Intellectual Property Act No. 36 of 2003), so we
 * report that separately instead of assuming worldwide public domain.
 */
function sriLankaStatus(b: GutendexBook): string {
  const deaths = b.authors.map((a) => a.death_year);
  const year = new Date().getFullYear();
  if (deaths.length && deaths.every((d) => d !== null && d + 70 < year))
    return 'likely public domain in Sri Lanka';
  return 'Sri Lankan copyright status uncertain (author death year unknown or recent)';
}

function toSummary(b: GutendexBook): BookSummary {
  const epub = b.formats['application/epub+zip'];
  return {
    provider: 'gutenberg',
    providerItemId: String(b.id),
    title: b.title,
    authors: b.authors.map((a) => a.name),
    language: b.languages.includes('en') ? 'en' : b.languages.includes('si') ? 'si' : 'other',
    coverUrl: b.formats['image/jpeg'],
    subjects: b.subjects.slice(0, 6),
    readable: epub && b.copyright === false ? 'in-app' : 'external',
    contentKind: epub ? 'epub' : undefined,
    externalUrl: `https://www.gutenberg.org/ebooks/${b.id}`,
    license: `Public domain in the USA; ${sriLankaStatus(b)}`,
    attribution: 'Project Gutenberg (via Gutendex)',
  };
}

/** Decodes the few XML entities that appear in Gutenberg's OPDS feed. */
const xmlText = (s: string) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&');

/**
 * Fallback when the public Gutendex instance is slow or down (observed during
 * Phase 0): Project Gutenberg's own official OPDS search feed.
 */
async function searchOpds(query: string, limit: number): Promise<BookSummary[]> {
  const res = await fetch(
    `https://www.gutenberg.org/ebooks/search.opds/?query=${encodeURIComponent(query)}`,
    {
      headers: { 'User-Agent': config.userAgent },
      signal: AbortSignal.timeout(20000),
    },
  );
  if (!res.ok) throw new Error(`Gutenberg OPDS HTTP ${res.status}`);
  const xml = await res.text();
  const out: BookSummary[] = [];
  for (const entry of xml.split('<entry>').slice(1)) {
    const id = entry.match(/<id>https?:\/\/www\.gutenberg\.org\/ebooks\/(\d+)\.opds<\/id>/)?.[1];
    const title = entry.match(/<title>([\s\S]*?)<\/title>/)?.[1];
    if (!id || !title) continue; // navigation entries ("Sort by...") have no book id
    const author = entry.match(/<content type="text">([\s\S]*?)<\/content>/)?.[1];
    out.push({
      provider: 'gutenberg',
      providerItemId: id,
      title: xmlText(title),
      authors: author ? [xmlText(author)] : [],
      language: 'en', // OPDS search results do not state the language
      coverUrl: `https://www.gutenberg.org/cache/epub/${id}/pg${id}.cover.medium.jpg`,
      readable: 'in-app',
      contentKind: 'epub',
      externalUrl: `https://www.gutenberg.org/ebooks/${id}`,
      license: 'Public domain in the USA; check Sri Lankan copyright (author life + 70 years)',
      attribution: 'Project Gutenberg',
    });
    if (out.length >= limit) break;
  }
  return out;
}

export const gutenberg: BookProvider = {
  id: 'gutenberg',
  name: 'Project Gutenberg',
  languages: ['en'],
  capabilities: 'Public-domain English ebooks with EPUB download (Gutendex API, Gutenberg OPDS fallback)',
  async search(query, { lang, limit, field }) {
    if (lang === 'si') return []; // Gutenberg has no Sinhala catalog.
    if (field === 'isbn') return []; // Gutenberg ebooks have no ISBNs.
    try {
      const param = field === 'subject' ? 'topic' : 'search';
      const url = `${BASE}?${param}=${encodeURIComponent(query)}&languages=en`;
      const data = await fetchJson<{ results: GutendexBook[] }>(url, { timeoutMs: 12000 });
      const results = data.results.map(toSummary);
      // Gutendex searches titles and authors together; narrow to the requested field.
      const words = query.toLowerCase().split(/\s+/).filter(Boolean);
      const has = (s: string) => words.every((w) => s.toLowerCase().includes(w));
      const narrowed =
        field === 'author'
          ? results.filter((b) => has(b.authors.join(' ')))
          : field === 'title'
            ? results.filter((b) => has(b.title))
            : results;
      return narrowed.slice(0, limit);
    } catch {
      return searchOpds(query, limit);
    }
  },
  async getDetails(id) {
    if (!/^\d+$/.test(id)) throw new Error('Invalid Gutenberg id');
    const b = await fetchJson<GutendexBook & { summaries?: string[] }>(`${BASE}${id}`, { timeoutMs: 10000 });
    return {
      description: b.summaries?.[0],
      translators: b.translators.map((t) => t.name),
      subjects: b.subjects.slice(0, 12),
      formats: ['EPUB'],
    };
  },
  async getContent(id) {
    if (!/^\d+$/.test(id)) throw new Error('Invalid Gutenberg id');
    let url = `https://www.gutenberg.org/ebooks/${id}.epub3.images`;
    try {
      const book = await fetchJson<GutendexBook>(`${BASE}${id}`, { timeoutMs: 8000 });
      if (book.copyright !== false) throw new Error('This Gutenberg book is still under copyright');
      url = book.formats['application/epub+zip'] ?? url;
    } catch (err) {
      if ((err as Error).message.includes('copyright')) throw err;
      /* Gutendex unreachable: use Gutenberg's canonical EPUB URL directly. */
    }
    return { kind: 'file', url, allowedHosts: ['gutenberg.org'], contentKind: 'epub' };
  },
};
