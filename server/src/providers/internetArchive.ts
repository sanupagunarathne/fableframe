import type { BookSummary } from '../../../shared/providers.ts';
import { detectLanguage } from '../../../shared/book.ts';
import { fetchJson, ProviderError } from '../http.ts';
import type { BookProvider } from './types.ts';

interface IADoc {
  identifier: string;
  title?: string;
  creator?: string | string[];
  language?: string | string[];
  date?: string;
  description?: string | string[];
  licenseurl?: string;
  format?: string[];
  collection?: string[];
}

const RESTRICTED = ['inlibrary', 'printdisabled', 'lendinglibrary', 'internetarchivebooks'];
const arr = (v: string | string[] | undefined) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const isRestricted = (collections: string[]) => collections.some((c) => RESTRICTED.includes(c));
const hasReadableFile = (formats: string[]) =>
  formats.some((f) => /^(Text PDF|EPUB|Additional Text PDF|Image Container PDF)$/.test(f));

function language(d: IADoc): BookSummary['language'] {
  const langs = arr(d.language).map((l) => l.toLowerCase());
  if (langs.some((l) => ['sin', 'si', 'sinhala', 'sinhalese'].includes(l))) return 'si';
  if (langs.some((l) => ['eng', 'en', 'english'].includes(l))) return 'en';
  // Language metadata is inconsistent on IA; fall back to the title's script.
  const t = detectLanguage(d.title ?? '');
  return t === 'si' ? 'si' : t === 'en' ? 'en' : 'und';
}

export const internetArchive: BookProvider = {
  id: 'internetarchive',
  name: 'Internet Archive',
  languages: ['si', 'en'],
  capabilities: 'Digitized books and scans (PDF/EPUB) where freely downloadable',
  async search(query, { lang, limit }) {
    const langQ =
      lang === 'si'
        ? ' AND language:(sin OR Sinhala OR Sinhalese OR si)'
        : lang === 'en'
          ? ' AND language:(eng OR English)'
          : '';
    // Strip Lucene syntax so user input cannot change the query structure.
    const terms = query.replace(/[:()"[\]{}^~*?\\/+\-!&|]/g, ' ').trim();
    const q = `(title:(${terms}) OR creator:(${terms}) OR subject:(${terms})) AND mediatype:texts${langQ}`;
    const fl = [
      'identifier',
      'title',
      'creator',
      'language',
      'date',
      'description',
      'licenseurl',
      'format',
      'collection',
    ];
    const params = new URLSearchParams({
      q,
      rows: String(limit),
      output: 'json',
      'sort[]': 'downloads desc',
    });
    fl.forEach((f) => params.append('fl[]', f));
    const data = await fetchJson<{ response: { docs: IADoc[] } }>(
      `https://archive.org/advancedsearch.php?${params}`,
      {
        timeoutMs: 25000,
      },
    );
    return data.response.docs.map((d): BookSummary => {
      const readable = hasReadableFile(d.format ?? []) && !isRestricted(d.collection ?? []);
      return {
        provider: 'internetarchive',
        providerItemId: d.identifier,
        title: d.title ?? d.identifier,
        authors: arr(d.creator),
        language: language(d),
        year: d.date?.slice(0, 4),
        description: arr(d.description)[0]
          ?.replace(/<[^>]+>/g, '')
          .slice(0, 400),
        coverUrl: `https://archive.org/services/img/${d.identifier}`,
        readable: readable ? 'in-app' : 'external',
        contentKind: readable ? (d.format?.includes('EPUB') ? 'epub' : 'pdf') : undefined,
        externalUrl: `https://archive.org/details/${d.identifier}`,
        license: d.licenseurl,
        attribution: 'Internet Archive',
      };
    });
  },
  async getContent(id) {
    // Re-check the actual files: search results alone do not guarantee a download.
    const meta = await fetchJson<{
      files?: { name: string; format?: string; private?: string }[];
      metadata?: { collection?: string | string[]; 'access-restricted-item'?: string };
    }>(`https://archive.org/metadata/${encodeURIComponent(id)}`);
    if (!meta.files) throw new ProviderError('Item not found', 404);
    if (meta.metadata?.['access-restricted-item'] === 'true' || isRestricted(arr(meta.metadata?.collection)))
      throw new ProviderError('This item is lending-only or restricted on the Internet Archive', 403);
    const files = meta.files.filter((f) => !f.private);
    const epub = files.find((f) => f.format === 'EPUB');
    const pdf = files.find((f) => f.format === 'Text PDF') ?? files.find((f) => /PDF/.test(f.format ?? ''));
    const pick = epub ?? pdf;
    if (!pick) throw new ProviderError('No PDF or EPUB file in this item', 404);
    return {
      kind: 'file',
      url: `https://archive.org/download/${encodeURIComponent(id)}/${pick.name.split('/').map(encodeURIComponent).join('/')}`,
      allowedHosts: ['archive.org'],
      contentKind: pick === epub ? 'epub' : 'pdf',
    };
  },
};
