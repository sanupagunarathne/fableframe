import http, { type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from '../app.ts';

/** Starts the real Express app on a free loopback port. */
export async function startApp() {
  const server = createApp().listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { base, close: () => new Promise((r) => server.close(r)) };
}

/**
 * Plain node:http GET (not fetch), so tests can replace the global fetch that
 * the providers use without affecting their own requests to the app.
 */
// Test responses are checked field by field by the assertions.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

export function get(
  url: string,
): Promise<{ status: number; headers: IncomingHttpHeaders; text: string; json: () => Json }> {
  return new Promise((resolve, reject) => {
    http
      .get(url, (res) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (c) => (text += c));
        res.on('end', () =>
          resolve({ status: res.statusCode ?? 0, headers: res.headers, text, json: () => JSON.parse(text) }),
        );
      })
      .on('error', reject);
  });
}

export type FakeMode = 'ok' | 'error' | 'rate-limit' | 'bad-json';

/**
 * TEST FIXTURE: a stand-in for the TMDB API with a handful of invented titles,
 * so cinema routes can be tested without a token or network. Never shipped.
 */
export async function startFakeTmdb(port = 0) {
  let mode: FakeMode = 'ok';
  const seen: string[] = [];
  const movie = (id: number, title: string, lang: string, date: string, genre: number) => ({
    id,
    title,
    original_title: title,
    original_language: lang,
    release_date: date,
    genre_ids: [genre],
    vote_average: 7,
    vote_count: 500,
    popularity: 10,
    overview: 'TEST FIXTURE',
    poster_path: null,
    backdrop_path: null,
    media_type: 'movie',
  });
  const movies = [
    movie(101, 'Fixture Drama', 'si', '1995-03-01', 18),
    movie(102, 'Fixture Comedy', 'en', '2021-06-01', 35),
    movie(103, 'Fixture Classic', 'si', '1978-01-01', 18),
  ];
  const page = (results: unknown[]) => ({ page: 1, total_pages: 1, total_results: results.length, results });
  const server = http.createServer((req, res) => {
    const u = new URL(req.url!, 'http://x');
    seen.push(u.pathname + u.search);
    if (req.headers.authorization !== 'Bearer test-token') {
      res.writeHead(401, { 'content-type': 'application/json' });
      return res.end('{"status_message":"Invalid API key"}');
    }
    if (mode === 'error') return res.writeHead(500).end('{}');
    if (mode === 'rate-limit') return res.writeHead(429).end('{}');
    if (mode === 'bad-json')
      return res.writeHead(200, { 'content-type': 'application/json' }).end('{not json');
    const p = u.pathname;
    let body: unknown;
    if (p.startsWith('/discover/movie')) {
      const lang = u.searchParams.get('with_original_language');
      const gte = u.searchParams.get('primary_release_date.gte') ?? '0000';
      const lte = u.searchParams.get('primary_release_date.lte') ?? '9999';
      body = page(
        movies.filter(
          (m) => (!lang || m.original_language === lang) && m.release_date >= gte && m.release_date <= lte,
        ),
      );
    } else if (p.startsWith('/search/') || p.startsWith('/trending') || /^\/(movie|tv)\/[a-z_]+$/.test(p))
      body = page(movies);
    else if (p.startsWith('/discover/tv')) body = page([]);
    else if (p.startsWith('/genre/')) body = { genres: [{ id: 18, name: 'Drama' }] };
    else if (/^\/movie\/\d+$/.test(p)) {
      const m = movies.find((x) => x.id === Number(p.split('/')[2]));
      if (m)
        body = {
          ...m,
          genres: [{ id: 18, name: 'Drama' }],
          runtime: 90,
          credits: { cast: [], crew: [{ id: 9, name: 'Fixture Novelist', job: 'Novel' }] },
          videos: { results: [] },
          keywords: { keywords: [] },
          recommendations: page([]),
          similar: page([]),
        };
    }
    res.writeHead(body ? 200 : 404, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body ?? { status_message: 'not found' }));
  });
  server.listen(port, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    seen,
    setMode: (m: FakeMode) => (mode = m),
    close: () => new Promise((r) => server.close(r)),
  };
}
