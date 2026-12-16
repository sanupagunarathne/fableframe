import { forYou } from '../cinema/foryou.ts';
import { findAdaptations } from '../cinema/adaptations.ts';
import { Router, type Response } from 'express';
import type {
  CatalogPage,
  CinemaHome,
  MediaSummary,
  MediaType,
  SeedRole,
  StreamQuery,
  StreamResponse,
} from '../../../shared/cinema.ts';
import { srtToVtt } from '../../../shared/subtitles.ts';
import * as tmdbApi from '../cinema/tmdb.ts';
import { mediaProviders } from '../cinema/providers/index.ts';
import { config } from '../config.ts';
import { fetchAllowedFile, ProviderError } from '../http.ts';

export const cinemaRouter = Router();

const isType = (t: string): t is MediaType => t === 'movie' || t === 'tv';
const intParam = (v: unknown, min = 1, max = 500) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : undefined;
};

function fail(res: Response, err: unknown) {
  const status = err instanceof ProviderError && err.status && err.status >= 400 ? err.status : 502;
  res
    .status(status)
    .json({ error: (err as Error).message, notConfigured: err instanceof tmdbApi.TmdbNotConfigured });
}

cinemaRouter.get('/status', (_req, res) => {
  res.json({
    tmdbConfigured: Boolean(config.tmdbToken),
    watchRegion: config.watchRegion,
    providers: mediaProviders.map(({ id, name, description }) => ({ id, name, description })),
  });
});

/** Dashboard rows. Each row is loaded independently so one failure does not empty the page. */
cinemaRouter.get('/home', async (_req, res) => {
  if (!config.tmdbToken) return fail(res, new tmdbApi.TmdbNotConfigured());
  const today = new Date().toISOString().slice(0, 10);
  const rows: [string, string, MediaType, () => Promise<CatalogPage>][] = [
    ['trending-movies', 'Trending movies', 'movie', () => tmdbApi.list('/trending/movie/week', {}, 'movie')],
    ['now-playing', 'Latest releases', 'movie', () => tmdbApi.list('/movie/now_playing', {}, 'movie')],
    ['trending-tv', 'Trending series', 'tv', () => tmdbApi.list('/trending/tv/week', {}, 'tv')],
    [
      'sinhala',
      'Sinhala cinema · සිංහල චිත්‍රපට',
      'movie',
      () =>
        tmdbApi.list(
          '/discover/movie',
          {
            with_original_language: 'si',
            sort_by: 'primary_release_date.desc',
            'primary_release_date.lte': today,
          },
          'movie',
        ),
    ],
    ['upcoming', 'Upcoming movies', 'movie', () => tmdbApi.list('/movie/upcoming', {}, 'movie')],
    ['popular-tv', 'Popular series', 'tv', () => tmdbApi.list('/tv/popular', {}, 'tv')],
    ['top-rated', 'Top rated movies', 'movie', () => tmdbApi.list('/movie/top_rated', {}, 'movie')],
  ];
  const sections = await Promise.all(
    rows.map(async ([id, title, type, load]): Promise<CinemaHome['sections'][number]> => {
      try {
        return { id, title, type, items: (await load()).results.slice(0, 20) };
      } catch (err) {
        return { id, title, type, items: [], error: (err as Error).message };
      }
    }),
  );
  res.json({ sections } satisfies CinemaHome);
});

cinemaRouter.get('/genres/:type', async (req, res) => {
  if (!isType(req.params.type)) return res.status(404).json({ error: 'Unknown type' });
  try {
    res.json(await tmdbApi.genres(req.params.type));
  } catch (err) {
    fail(res, err);
  }
});

const SORTS = {
  popular: { movie: 'popularity.desc', tv: 'popularity.desc' },
  newest: { movie: 'primary_release_date.desc', tv: 'first_air_date.desc' },
  rating: { movie: 'vote_average.desc', tv: 'vote_average.desc' },
} as const;

/**
 * Browse by language(s) and genre(s). Several languages are fetched with one
 * request each and merged, so selecting Sinhala + Tamil shows both.
 */
cinemaRouter.get('/discover/:type', async (req, res) => {
  const type = req.params.type;
  if (!isType(type)) return res.status(404).json({ error: 'Unknown type' });
  const langs = String(req.query.langs ?? '')
    .split(',')
    .filter((l) => /^[a-z]{2}$/.test(l))
    .slice(0, 8);
  const genres = String(req.query.genres ?? '')
    .split(',')
    .filter((g) => /^\d+$/.test(g))
    .slice(0, 6);
  const sort =
    (req.query.sort as keyof typeof SORTS) in SORTS ? (req.query.sort as keyof typeof SORTS) : 'popular';
  const page = intParam(req.query.page) ?? 1;
  const today = new Date().toISOString().slice(0, 10);
  const dateKey = type === 'movie' ? 'primary_release_date.lte' : 'first_air_date.lte';
  const from = intParam(req.query.from, 1880, 2100);
  const to = intParam(req.query.to, 1880, 2100);
  const dateField = type === 'movie' ? 'primary_release_date' : 'first_air_date';
  const latest = [sort === 'newest' ? today : undefined, to && to >= 1880 ? `${to}-12-31` : undefined]
    .filter((x): x is string => !!x)
    .sort()[0];
  const base = {
    sort_by: SORTS[sort][type],
    // Genres: "|" means any of them.
    with_genres: genres.join('|') || undefined,
    page,
    ...(latest ? { [dateKey]: latest } : {}),
    ...(from && from >= 1880 ? { [`${dateField}.gte`]: `${from}-01-01` } : {}),
    // Avoid titles rated by a handful of votes; smaller cinemas get a lower bar.
    ...(sort === 'rating' ? { 'vote_count.gte': langs.length ? 10 : 200 } : {}),
  };
  try {
    const pages = await Promise.all(
      (langs.length ? langs : [undefined]).map((l) =>
        tmdbApi.list(`/discover/${type}`, { ...base, with_original_language: l }, type),
      ),
    );
    const seen = new Set<number>();
    const merged: MediaSummary[] = [];
    // Interleave so every selected language is represented near the top.
    for (let i = 0; i < 20; i++)
      for (const p of pages) {
        const item = p.results[i];
        if (item && !seen.has(item.id)) {
          seen.add(item.id);
          merged.push(item);
        }
      }
    res.json({
      page,
      totalPages: Math.max(...pages.map((p) => p.totalPages)),
      totalResults: pages.reduce((a, p) => a + p.totalResults, 0),
      results: merged,
    } satisfies CatalogPage);
  } catch (err) {
    fail(res, err);
  }
});

cinemaRouter.get('/search', async (req, res) => {
  const q = String(req.query.q ?? '')
    .trim()
    .slice(0, 200);
  if (!q) return res.status(400).json({ error: 'Missing query' });
  const type = ['movie', 'tv'].includes(String(req.query.type)) ? String(req.query.type) : 'multi';
  const page = intParam(req.query.page) ?? 1;
  try {
    res.json(
      await tmdbApi.list(
        `/search/${type}`,
        { query: q, page, include_adult: 'false' },
        type === 'multi' ? undefined : (type as MediaType),
      ),
    );
  } catch (err) {
    fail(res, err);
  }
});

/** Release radar and recommendations: ?seeds=movie:653:favorite,tv:1396:watching */
cinemaRouter.get('/for-you', async (req, res) => {
  const roles = new Set(['favorite', 'finished', 'watching', 'watchlist']);
  const seeds = String(req.query.seeds ?? '')
    .split(',')
    .map((x) => x.split(':'))
    .filter(([t, id, r]) => isType(t ?? '') && /^\d{1,9}$/.test(id ?? '') && roles.has(r ?? ''))
    .slice(0, 60)
    .map(([t, id, r]) => ({ type: t as MediaType, id: Number(id), role: r as SeedRole }));
  try {
    res.json(await forYou(seeds));
  } catch (err) {
    fail(res, err);
  }
});

/** Screen adaptations of a book: ?title=…&authors=a|b */
cinemaRouter.get('/adaptations', async (req, res) => {
  const title = String(req.query.title ?? '')
    .trim()
    .slice(0, 200);
  const authors = String(req.query.authors ?? '')
    .split('|')
    .map((a) => a.trim().slice(0, 120))
    .filter(Boolean)
    .slice(0, 5);
  if (!title) return res.status(400).json({ error: 'Missing title' });
  try {
    res.json({ items: await findAdaptations(title, authors) });
  } catch (err) {
    fail(res, err);
  }
});

cinemaRouter.get('/tv/:id/season/:n', async (req, res) => {
  const id = intParam(req.params.id, 1, 1e9);
  const n = intParam(req.params.n, 0, 500);
  if (!id || n === undefined) return res.status(400).json({ error: 'Bad id' });
  try {
    res.json(await tmdbApi.season(id, n));
  } catch (err) {
    fail(res, err);
  }
});

/**
 * Media provider engine: asks every provider for verified playable streams.
 * Each provider is settled on its own and reported, like the book search.
 */
cinemaRouter.get('/streams/:type/:id', async (req, res) => {
  const type = req.params.type;
  const id = intParam(req.params.id, 1, 1e9);
  if (!isType(type) || !id) return res.status(400).json({ error: 'Bad request' });
  try {
    const d = await tmdbApi.details(type, id);
    const query: StreamQuery = {
      type,
      tmdbId: id,
      title: d.title,
      originalTitle: d.originalTitle,
      year: d.date ? Number(d.date.slice(0, 4)) : undefined,
      imdbId: d.imdbId,
      season: intParam(req.query.season, 0),
      episode: intParam(req.query.episode, 1, 5000),
      videos: d.videos,
    };
    const body: StreamResponse = { streams: [], external: [], providers: [] };
    await Promise.all(
      mediaProviders.map(async (p) => {
        try {
          const r = await p.find(query);
          body.streams.push(...r.streams);
          body.external.push(...r.external);
          body.providers.push({ id: p.id, name: p.name, ok: true, count: r.streams.length });
        } catch (err) {
          body.providers.push({ id: p.id, name: p.name, ok: false, count: 0, error: (err as Error).message });
        }
      }),
    );
    // Full titles first, then trailers.
    const order = (s: StreamResponse['streams'][number]) => (s.content === 'full' ? 0 : 1);
    body.streams.sort((a, b) => order(a) - order(b));
    res.json(body);
  } catch (err) {
    fail(res, err);
  }
});

/**
 * Subtitle files of Internet Archive items, converted to WebVTT. Restricted to
 * archive.org and to .srt/.vtt names: this is not a general proxy.
 */
cinemaRouter.get('/subtitle', async (req, res) => {
  const item = String(req.query.item ?? '');
  const file = String(req.query.file ?? '');
  if (!/^[\w.-]{1,100}$/.test(item) || !/^[^\\]{1,200}\.(srt|vtt)$/i.test(file) || file.includes('..'))
    return res.status(400).json({ error: 'Bad subtitle request' });
  try {
    const url = `https://archive.org/download/${encodeURIComponent(item)}/${file.split('/').map(encodeURIComponent).join('/')}`;
    const r = await fetchAllowedFile(url, ['archive.org'], {
      maxBytes: 2_000_000,
      accept: /text|octet-stream|srt|vtt/,
    });
    const text = await new Response(r.body).text();
    res.type('text/vtt').send(srtToVtt(text));
  } catch (err) {
    fail(res, err);
  }
});

cinemaRouter.get('/:type/:id', async (req, res) => {
  const type = req.params.type;
  const id = intParam(req.params.id, 1, 1e9);
  if (!isType(type) || !id) return res.status(404).json({ error: 'Not found' });
  try {
    res.json(await tmdbApi.details(type, id));
  } catch (err) {
    fail(res, err);
  }
});
