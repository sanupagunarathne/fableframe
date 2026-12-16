import { Router } from 'express';
import { Readable } from 'node:stream';
import { mergeResults, normalizeForMatch } from '../../../shared/merge.ts';
import type { BookSummary, MergedBook, ProviderStatus, SearchResponse } from '../../../shared/providers.ts';
import { cached } from '../cache.ts';
import { fetchAllowedFile, ProviderError } from '../http.ts';
import { bookProviders, getBookProvider } from '../providers/index.ts';
import type { SearchOptions } from '../providers/types.ts';

export const booksRouter = Router();

const SEARCH_TTL = 6 * 60 * 60 * 1000;
const CONTENT_TTL = 7 * 24 * 60 * 60 * 1000;

booksRouter.get('/providers', (_req, res) => {
  res.json(
    bookProviders.map(({ id, name, languages, capabilities }) => ({ id, name, languages, capabilities })),
  );
});

booksRouter.get('/search', async (req, res) => {
  const q = String(req.query.q ?? '')
    .trim()
    .slice(0, 200);
  if (!q) return res.status(400).json({ error: 'Missing query' });
  const lang = (
    ['si', 'en', 'all'].includes(String(req.query.lang)) ? req.query.lang : 'all'
  ) as SearchOptions['lang'];
  const wanted = req.query.providers ? String(req.query.providers).split(',') : null;
  const providers = bookProviders.filter((p) => !wanted || wanted.includes(p.id));

  const statuses: ProviderStatus[] = [];
  const all: BookSummary[] = [];
  // One failing provider must not break the search: settle each independently.
  await Promise.all(
    providers.map(async (p) => {
      try {
        const r = await cached(`search:${p.id}:${lang}:${q.toLowerCase()}`, SEARCH_TTL, () =>
          p.search(q, { lang, limit: 20 }),
        );
        all.push(...r.value);
        statuses.push({
          provider: p.id,
          name: p.name,
          ok: true,
          count: r.value.length,
          cached: r.cached,
          error: r.stale ? 'Provider unavailable, showing cached results' : undefined,
        });
      } catch (err) {
        statuses.push({ provider: p.id, name: p.name, ok: false, count: 0, error: (err as Error).message });
      }
    }),
  );
  // Keep a stable provider order (Sinhala sources first).
  const order = (id: string) => bookProviders.findIndex((p) => p.id === id);
  statuses.sort((a, b) => order(a.provider) - order(b.provider));
  all.sort((a, b) => order(a.provider) - order(b.provider));
  const filtered = lang === 'all' ? all : all.filter((b) => b.language === lang || b.language === 'und');
  const body: SearchResponse = { query: q, results: rank(mergeResults(filtered), q), providers: statuses };
  res.json(body);
});

/**
 * Simple relevance ranking: share of query words found in title/author, with a
 * bonus for books that can be read inside the app. Ties keep provider order.
 */
function rank(results: MergedBook[], query: string): MergedBook[] {
  const words = normalizeForMatch(query).split(' ').filter(Boolean);
  const score = (m: MergedBook) => {
    const hay = normalizeForMatch(`${m.primary.title} ${m.primary.authors.join(' ')}`);
    const hit = words.filter((w) => hay.includes(w)).length / Math.max(words.length, 1);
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
