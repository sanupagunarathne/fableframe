import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { BookSummary } from '../../../shared/providers.ts';
import { bookProviders } from '../providers/index.ts';
import type { BookProvider } from '../providers/types.ts';
import { get, startApp } from '../testing/helpers.ts';

let app: Awaited<ReturnType<typeof startApp>>;
const api = (path: string) => get(`${app.base}/api/books${path}`);

// TEST FIXTURES: one working source and one that is down, in place of the real providers.
const book = (
  id: string,
  title: string,
  authors: string[],
  language: BookSummary['language'],
): BookSummary => ({
  provider: 'fixture',
  providerItemId: id,
  title,
  authors,
  language,
  readable: 'in-app',
  contentKind: 'pdf',
});
const working: BookProvider = {
  id: 'fixture',
  name: 'Fixture source',
  languages: ['si', 'en'],
  capabilities: 'TEST FIXTURE',
  romanizedMetadata: true,
  search: async (q, opts) => {
    if (opts.field === 'isbn') return q === '9789550000000' ? [book('isbn', 'By ISBN', [], 'en')] : [];
    return [
      book('1', 'Madol Doova', ['Martin Wickramasinghe'], 'si'),
      book('2', 'Pride and Prejudice', ['Jane Austen'], 'en'),
    ].filter((b) => (opts.lang === 'all' || b.language === opts.lang) && /madol|pride/i.test(q));
  },
  getDetails: () => Promise.reject(new Error('details source offline')),
  getContent: async () => ({
    kind: 'file',
    url: 'https://evil.example/book.pdf',
    allowedHosts: ['archive.org'],
    contentKind: 'pdf',
  }),
};
const down: BookProvider = {
  id: 'down',
  name: 'Offline source',
  languages: ['si'],
  capabilities: 'TEST FIXTURE',
  search: () => Promise.reject(new Error('HTTP 503 (Service Unavailable)')),
};

beforeAll(async () => {
  bookProviders.splice(0, bookProviders.length, down, working);
  app = await startApp();
});
afterAll(() => app.close());

describe('books API', () => {
  it('needs a query', async () => {
    expect((await api('/search?q=')).status).toBe(400);
  });

  it('returns results from working sources when another source is down', async () => {
    const r = await api('/search?q=madol%20doova&lang=all');
    expect(r.status).toBe(200);
    const body = r.json();
    expect(body.results[0].primary.title).toBe('Madol Doova');
    expect(body.providers).toEqual([
      expect.objectContaining({ provider: 'down', ok: false, error: expect.stringMatching(/503/) }),
      expect.objectContaining({ provider: 'fixture', ok: true }),
    ]);
  });

  it('also searches romanized forms of a Sinhala-script query', async () => {
    const r = await api(`/search?q=${encodeURIComponent('මඩොල් දූව')}&lang=si`);
    const body = r.json();
    expect(body.variants.length).toBeGreaterThan(0);
    expect(body.results.map((m: { primary: BookSummary }) => m.primary.title)).toContain('Madol Doova');
  });

  it('filters by language', async () => {
    const r = await api('/search?q=pride%20madol&lang=en');
    expect(r.json().results.map((m: { primary: BookSummary }) => m.primary.language)).toEqual(['en']);
  });

  it('detects ISBN queries', async () => {
    const r = await api('/search?q=978-955-000-000-0');
    expect(r.json().field).toBe('isbn');
  });

  it('treats failing details as optional', async () => {
    const r = await api('/fixture/details?id=1');
    expect(r.status).toBe(200);
    expect(r.json().unavailable).toMatch(/offline/);
  });

  it('refuses to download from hosts the source did not allow', async () => {
    const r = await api('/fixture/content?id=1');
    expect(r.status).toBe(403);
    expect(r.json().error).toMatch(/not permitted/);
  });

  it('answers unknown sources and categories with 404', async () => {
    expect((await api('/nope/content?id=1')).status).toBe(404);
    expect((await api('/down/content?id=1')).status).toBe(404);
    expect((await api('/browse/no-such-category')).status).toBe(404);
  });
});
