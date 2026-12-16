import type { BookSummary } from '../../../shared/providers.ts';
import { detectLanguage } from '../../../shared/book.ts';
import { fetchJson, ProviderError } from '../http.ts';
import type { BookProvider } from './types.ts';

const API = 'https://si.wikibooks.org/w/api.php';
const MAX_CHAPTERS = 150;

function api(params: Record<string, string>) {
  const q = new URLSearchParams({ format: 'json', formatversion: '2', ...params });
  return `${API}?${q}`;
}

const pageUrl = (title: string) =>
  `https://si.wikibooks.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;

async function parsePage(title: string): Promise<string> {
  const data = await fetchJson<{ parse?: { text: string }; error?: { info: string } }>(
    api({
      action: 'parse',
      page: title,
      prop: 'text',
      disableeditsection: '1',
      disabletoc: '1',
      redirects: '1',
    }),
  );
  if (!data.parse) throw new ProviderError(data.error?.info ?? 'Page not found', 404);
  return data.parse.text;
}

/** Subpage titles in the order they are linked from the book's main page. */
function linkedSubpages(rootTitle: string, html: string): string[] {
  const prefix = rootTitle.replace(/ /g, '_') + '/';
  const seen = new Set<string>();
  for (const m of html.matchAll(/href="\/wiki\/([^"#?]+)/g)) {
    const t = decodeURIComponent(m[1]!);
    if (t.startsWith(prefix)) seen.add(t.replace(/_/g, ' '));
  }
  return [...seen];
}

async function allSubpages(rootTitle: string): Promise<string[]> {
  const data = await fetchJson<{ query: { allpages: { title: string }[] } }>(
    api({ action: 'query', list: 'allpages', apprefix: rootTitle + '/', apnamespace: '0', aplimit: '500' }),
  );
  return data.query.allpages.map((p) => p.title);
}

export const wikibooks: BookProvider = {
  id: 'wikibooks-si',
  name: 'Sinhala Wikibooks',
  languages: ['si'],
  capabilities: 'Sinhala books written on Wikibooks (CC BY-SA), read as chapters',
  async search(query, { lang, limit, field }) {
    if (lang === 'en') return [];
    // Wikibooks pages have no author or ISBN metadata.
    if (field === 'author' || field === 'isbn') return [];
    const srsearch = field === 'title' ? `intitle:${query}` : query;
    const data = await fetchJson<{ query: { search: { title: string; snippet: string }[] } }>(
      api({ action: 'query', list: 'search', srsearch, srnamespace: '0', srlimit: String(limit * 2) }),
    );
    // Show books (root pages) rather than individual chapter subpages.
    const roots = new Map<string, string>();
    for (const r of data.query.search) {
      const root = r.title.split('/')[0]!;
      if (!roots.has(root)) roots.set(root, r.snippet.replace(/<[^>]+>/g, ''));
    }
    return [...roots].slice(0, limit).map(([title, snippet]) => {
      const l = detectLanguage(title + ' ' + snippet);
      return {
        provider: 'wikibooks-si',
        providerItemId: title,
        title,
        authors: ['Wikibooks contributors'],
        language: l === 'en' ? 'en' : 'si',
        description: snippet || undefined,
        readable: 'in-app',
        contentKind: 'html-chapters',
        externalUrl: pageUrl(title),
        license: 'CC BY-SA 4.0',
        // Human-readable link in the attribution text (CC BY-SA asks for a link to the source).
        attribution: `“${title}”, Sinhala Wikibooks contributors, https://si.wikibooks.org/wiki/${title.replace(/ /g, '_')}`,
      } satisfies BookSummary;
    });
  },
  async getDetails(title) {
    const html = await parsePage(title);
    const linked = linkedSubpages(title, html).length;
    return { chapters: 1 + (linked || (await allSubpages(title)).length) };
  },
  async getContent(title) {
    const rootHtml = await parsePage(title);
    let subpages = linkedSubpages(title, rootHtml);
    if (subpages.length === 0) subpages = await allSubpages(title);
    const chapters = [{ title, html: rootHtml }];
    // Sequential requests: Wikimedia asks clients not to hammer the API.
    for (const sub of subpages.slice(0, MAX_CHAPTERS)) {
      try {
        chapters.push({ title: sub.slice(title.length + 1) || sub, html: await parsePage(sub) });
      } catch {
        /* skip missing subpage */
      }
    }
    return { kind: 'html-chapters', chapters };
  },
};
