import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../config.ts';
import { mediaProviders } from '../cinema/providers/index.ts';
import { get, startApp, startFakeTmdb } from '../testing/helpers.ts';

let app: Awaited<ReturnType<typeof startApp>>;
let tmdb: Awaited<ReturnType<typeof startFakeTmdb>>;
const api = (path: string) => get(`${app.base}/api${path}`);

beforeAll(async () => {
  tmdb = await startFakeTmdb();
  config.tmdbApiBase = tmdb.url;
  // Media providers would reach archive.org / YouTube: replace them with fixtures.
  mediaProviders.splice(
    0,
    mediaProviders.length,
    {
      id: 'fixture',
      name: 'Fixture provider',
      description: 'TEST FIXTURE',
      find: async () => ({
        streams: [
          { id: 't', provider: 'fixture', kind: 'youtube', content: 'trailer', label: 'Trailer', url: 'x' },
          { id: 'f', provider: 'fixture', kind: 'file', content: 'full', label: 'Film', url: 'y' },
        ] as never,
        external: [],
      }),
    },
    {
      id: 'broken',
      name: 'Broken provider',
      description: '',
      find: () => Promise.reject(new Error('offline')),
    },
  );
  app = await startApp();
});
afterAll(async () => {
  await app.close();
  await tmdb.close();
});

describe('cinema API', () => {
  it('reports its configuration without the token', async () => {
    const r = await api('/cinema/status');
    expect(r.json().tmdbConfigured).toBe(true);
    expect(r.text).not.toContain('test-token');
  });

  it('sends the token to TMDB as a bearer header, not in the URL', async () => {
    expect((await api('/cinema/search?q=fixture')).status).toBe(200);
    expect(tmdb.seen.some((u) => u.includes('test-token'))).toBe(false);
  });

  it('maps TMDB titles to the shared model', async () => {
    const r = await api('/cinema/movie/101');
    expect(r.status).toBe(200);
    expect(r.json()).toMatchObject({
      type: 'movie',
      id: 101,
      title: 'Fixture Drama',
      originalLanguage: 'si',
    });
    expect(r.json().basedOn.authors[0].name).toBe('Fixture Novelist');
  });

  it('filters discover by language and years (from=1990&to=1999)', async () => {
    const r = await api('/cinema/discover/movie?langs=si&from=1990&to=1999');
    expect(r.json().results.map((m: { id: number }) => m.id)).toEqual([101]);
    const out = await api('/cinema/discover/movie?langs=en&from=1990&to=1999');
    expect(out.json().results).toEqual([]);
  });

  it('validates input', async () => {
    expect((await api('/cinema/search?q=')).status).toBe(400);
    expect((await api('/cinema/adaptations?title=')).status).toBe(400);
    expect((await api('/cinema/tv/abc/season/1')).status).toBe(400);
    expect((await api('/cinema/streams/book/1')).status).toBe(400);
    expect((await api('/cinema/person/1')).status).toBe(404);
  });

  it('ignores malformed For You seeds instead of failing', async () => {
    const r = await api('/cinema/for-you?seeds=movie:101:favorite,../../etc:1:x,tv:abc:watching');
    expect(r.status).toBe(200);
    expect(r.json().profile.languages).toContain('si');
  });

  it('refuses subtitle paths that try to leave the item', async () => {
    expect((await api('/cinema/subtitle?item=x&file=../../secret.srt')).status).toBe(400);
    expect((await api('/cinema/subtitle?item=x&file=a.exe')).status).toBe(400);
    expect((await api('/cinema/subtitle?item=a/b&file=a.srt')).status).toBe(400);
  });

  it('keeps going when one media provider fails, and lists full films first', async () => {
    const r = await api('/cinema/streams/movie/101');
    expect(r.status).toBe(200);
    const body = r.json();
    expect(body.streams.map((s: { content: string }) => s.content)).toEqual(['full', 'trailer']);
    expect(body.providers).toContainEqual(
      expect.objectContaining({ id: 'broken', ok: false, error: 'offline' }),
    );
  });

  it('serves cached details while TMDB is failing', async () => {
    tmdb.setMode('error');
    try {
      expect((await api('/cinema/movie/101')).status).toBe(200);
    } finally {
      tmdb.setMode('ok');
    }
  });

  it('reports TMDB errors, rate limits and bad responses as JSON errors', async () => {
    try {
      tmdb.setMode('error');
      const e = await api('/cinema/movie/102');
      expect(e.status).toBeGreaterThanOrEqual(500);
      expect(e.json().error).toMatch(/HTTP 500/);
      tmdb.setMode('rate-limit');
      const rl = await api('/cinema/search?q=rate');
      expect(rl.status).toBe(429);
      expect(rl.json().error).toMatch(/rate limit/);
      tmdb.setMode('bad-json');
      const bad = await api('/cinema/search?q=badjson');
      expect(bad.status).toBe(502);
    } finally {
      tmdb.setMode('ok');
    }
  });

  it('explains when TMDB is not configured', async () => {
    const token = config.tmdbToken;
    config.tmdbToken = undefined;
    try {
      const r = await api('/cinema/home');
      expect(r.status).toBe(503);
      expect(r.json()).toMatchObject({ notConfigured: true });
      expect((await api('/cinema/status')).json().tmdbConfigured).toBe(false);
    } finally {
      config.tmdbToken = token;
    }
  });
});

describe('server basics', () => {
  it('answers unknown API paths with JSON 404', async () => {
    const r = await api('/nothing-here');
    expect(r.status).toBe(404);
    expect(r.json()).toEqual({ error: 'Not found' });
  });
  it('does not advertise the framework', async () => {
    expect((await api('/health')).headers['x-powered-by']).toBeUndefined();
  });
  it('serves only known OCR models', async () => {
    expect((await api('/ocr/lang/fra.traineddata.gz')).status).toBe(404);
    expect((await api('/ocr/lang/..%2f..%2fpackage.json')).status).toBe(404);
  });
});
