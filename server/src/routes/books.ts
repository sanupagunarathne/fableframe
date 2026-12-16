import { Router } from 'express';
import { Readable } from 'node:stream';
import { categoryById } from '../../../shared/categories.ts';
import { cleanAuthorName, mergeResults, normalizeForMatch } from '../../../shared/merge.ts';
import {
  looksLikeIsbn,
  type BookDetails,
  type BookSummary,
  type MergedBook,
  type ProviderStatus,
  type SearchField,
  type SearchResponse,
} from '../../../shared/providers.ts';
import { hasSinhala, looseKey, sinhalaToPlain, sinhalaToPopular } from '../../../shared/transliterate.ts';
import { cached } from '../cache.ts';
import { fetchAllowedFile, ProviderError } from '../http.ts';
import { bookProviders, getBookProvider } from '../providers/index.ts';
import type { BookProvider, SearchOptions } from '../providers/types.ts';

export const booksRouter = Router();

const SEARCH_TTL = 6 * 60 * 60 * 1000;
const CONTENT_TTL = 7 * 24 * 60 * 60 * 1000;

booksRouter.get('/providers', (_req, res) => {
  res.json(
    bookProviders.map(({ id, name, languages, capabilities }) => ({ id, name, languages, capabilities })),
  );
});

const FIELDS: SearchField[] = ['any', 'title', 'author', 'subject', 'isbn'];

function parseLang(v: unknown): SearchOptions['lang'] {
  return v === 'si' || v === 'en' ? v : 'all';
}

/**
 * Runs one query against every provider. One failing provider must not break
 * the search, so each is settled independently and reported in `statuses`.
 * Sinhala-script queries are also sent in romanized form to providers whose
 * catalogues use romanized titles.
 */
async function searchAll(
  q: string,
  lang: SearchOptions['lang'],
  field: SearchField,
  providers: BookProvider[],
  statusMap: Map<string, ProviderStatus>,
): Promise<{ items: BookSummary[]; variants: string[] }> {
  const variants =
    hasSinhala(q) && lang !== 'en' && field !== 'isbn'
      ? [...new Set([sinhalaToPlain(q), sinhalaToPopular(q)])].filter((v) => v !== q)
      : [];
  const items: BookSummary[] = [];
  await Promise.all(
    providers.map(async (p) => {
      const queries = [q, ...(p.romanizedMetadata ? variants : [])];
      const status = statusMap.get(p.id) ?? { provider: p.id, name: p.name, ok: false, count: 0 };
      statusMap.set(p.id, status);
      for (const query of queries) {
        try {
          const r = await cached(`search:${p.id}:${lang}:${field}:${query.toLowerCase()}`, SEARCH_TTL, () =>
            p.search(query, { lang, limit: 20, field }),
          );
          items.push(...r.value);
          status.ok = true;
          status.count += r.value.length;
          status.cached = r.cached;
          if (r.stale) status.error = 'Provider unavailable, showing cached results';
        } catch (err) {
          if (!status.ok) status.error = (err as Error).message;
        }
      }
    }),
  );
  return { items, variants };
}

const order = (id: string) => bookProviders.findIndex((p) => p.id === id);

function finish(items: BookSummary[], lang: SearchOptions['lang'], statusMap: Map<string, ProviderStatus>) {
  // Keep a stable provider order (Sinhala sources first).
  const statuses = [...statusMap.values()].sort((a, b) => order(a.provider) - order(b.provider));
  for (const s of statuses) if (s.ok && !s.error?.includes('cached')) delete s.error;
  const seen = new Set<string>();
  for (const b of items) b.authors = [...new Set(b.authors.map(cleanAuthorName))];
  const unique = items
    .sort((a, b) => order(a.provider) - order(b.provider))
    .filter((b) => {
      const k = `${b.provider}:${b.providerItemId}`;
      return !seen.has(k) && (seen.add(k), true);
    });
  const filtered =
    lang === 'all' ? unique : unique.filter((b) => b.language === lang || b.language === 'und');
  return { merged: mergeResults(filtered), statuses };
}

booksRouter.get('/search', async (req, res) => {
  const q = String(req.query.q ?? '')
    .trim()
    .slice(0, 200);
  if (!q) return res.status(400).json({ error: 'Missing query' });
  const lang = parseLang(req.query.lang);
  let field = (FIELDS.includes(req.query.by as SearchField) ? req.query.by : 'any') as SearchField;
  if (field === 'any' && looksLikeIsbn(q)) field = 'isbn';
  const wanted = req.query.providers ? String(req.query.providers).split(',') : null;
  const providers = bookProviders.filter((p) => !wanted || wanted.includes(p.id));

  const statusMap = new Map<string, ProviderStatus>();
  const { items, variants } = await searchAll(q, lang, field, providers, statusMap);
  const { merged, statuses } = finish(items, lang, statusMap);
  const body: SearchResponse = {
    query: q,
    field,
    variants,
    results: rank(merged, [q, ...variants]),
    providers: statuses,
  };
  res.json(body);
});

/** Category browsing: runs the category's searches and merges them. */
booksRouter.get('/browse/:category', async (req, res) => {
  const category = categoryById(req.params.category);
  if (!category) return res.status(404).json({ error: 'Unknown category' });
  const statusMap = new Map<string, ProviderStatus>();
  const all: BookSummary[] = [];
  await Promise.all(
    category.queries.map(async ({ q, by }) => {
      const { items } = await searchAll(q, category.lang, by, bookProviders, statusMap);
      all.push(...items);
    }),
  );
  const { merged, statuses } = finish(all, category.lang, statusMap);
  // No query to rank against: readable books first, then books with covers.
  const score = (m: MergedBook) =>
    (m.sources.some((s) => s.readable === 'in-app') ? 2 : 0) + (m.primary.coverUrl ? 1 : 0);
  const body: SearchResponse = {
    query: category.en,
    results: merged
      .map((m, i) => ({ m, i, s: score(m) }))
      .sort((a, b) => b.s - a.s || a.i - b.i)
      .map((x) => x.m),
    providers: statuses,
  };
  res.json(body);
});

/** Extra metadata for one source of a book. */
booksRouter.get('/:provider/details', async (req, res) => {
  const provider = getBookProvider(req.params.provider);
  const id = String(req.query.id ?? '');
  if (!provider || !id) return res.status(404).json({ error: 'Unknown source' });
  if (!provider.getDetails) return res.json({});
  try {
    const r = await cached(`details:${provider.id}:${id}`, CONTENT_TTL, () => provider.getDetails!(id));
    res.json(r.value);
  } catch (err) {
    // Details are optional extras: report the problem without failing the request.
    res.json({ unavailable: (err as Error).message } satisfies BookDetails);
  }
});

/**
 * Relevance ranking: share of query words found in title/author (compared
 * loosely so Sinhala script, romanized and differently spelled forms match),
 * with a bonus for books that can be read inside the app. Ties keep provider order.
 */
function rank(results: MergedBook[], queries: string[]): MergedBook[] {
  const wordSets = queries.map((q) => normalizeForMatch(q).split(' ').filter(Boolean).map(looseKey));
  const score = (m: MergedBook) => {
    const hay = m.sources
      .flatMap((s) => [s.title, ...s.authors])
      .map((t) => normalizeForMatch(t).split(' ').map(looseKey).join(' '))
      .join(' ');
    const hit = Math.max(
      ...wordSets.map(
        (ws) => ws.filter((w) => w.length > 1 && hay.includes(w)).length / Math.max(ws.length, 1),
      ),
    );
    const readable = m.sources.some((s) => s.readable === 'in-app') ? 0.3 : 0;
    return hit + readable + Math.min(m.sources.length - 1, 2) * 0.1;
  };
  return results
    .map((m, i) => ({ m, i, s: score(m) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.m);
}

/** Retrieves readable content for a book: a file stream (EPUB/PDF) or HTML chapters as JSON. */
booksRouter.get('/:provider/content', async (req, res) => {
  const provider = getBookProvider(req.params.provider);
  const id = String(req.query.id ?? '');
  if (!provider?.getContent || !id)
    return res.status(404).json({ error: 'This source cannot be read in the app' });
  try {
    const descriptor = await cached(`content:${provider.id}:${id}`, CONTENT_TTL, () =>
      provider.getContent!(id),
    );
    const content = descriptor.value;
    if (content.kind === 'html-chapters') return res.json(content);
    const file = await fetchAllowedFile(content.url, content.allowedHosts, {
      accept: /epub|pdf|octet-stream|zip/,
    });
    res.setHeader(
      'Content-Type',
      content.contentKind === 'epub' ? 'application/epub+zip' : 'application/pdf',
    );
    res.setHeader('X-Content-Kind', content.contentKind);
    if (file.length) res.setHeader('Content-Length', String(file.length));
    Readable.fromWeb(file.body as import('node:stream/web').ReadableStream).pipe(res);
  } catch (err) {
    const status = err instanceof ProviderError && err.status && err.status >= 400 ? err.status : 502;
    res.status(status).json({ error: (err as Error).message });
  }
});
