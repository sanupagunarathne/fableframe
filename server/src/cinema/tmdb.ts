import type {
  BasedOn,
  CatalogPage,
  EpisodeSummary,
  Genre,
  MediaDetails,
  MediaSummary,
  MediaType,
  Person,
  SeasonDetails,
  Video,
  WatchAvailability,
  WatchProvider,
} from '../../../shared/cinema.ts';
import { cached } from '../cache.ts';
import { config } from '../config.ts';
import { fetchJson, ProviderError } from '../http.ts';

/**
 * The Movie Database (TMDB) API v3: catalog and availability information only.
 * Docs: https://developer.themoviedb.org/ . Authentication uses the "API Read
 * Access Token" as a bearer token. Responses are cached locally so that the
 * same page does not hit the API repeatedly.
 */

const IMG = 'https://image.tmdb.org/t/p';
export const img = (path: string | null | undefined, size: string) =>
  path ? `${IMG}/${size}${path}` : undefined;

export const TTL = {
  list: 3 * 60 * 60 * 1000, // trending / popular change during the day
  details: 24 * 60 * 60 * 1000,
  genres: 7 * 24 * 60 * 60 * 1000,
};

export class TmdbNotConfigured extends ProviderError {
  constructor() {
    super('TMDB is not configured: set TMDB_READ_TOKEN in .env (free token from themoviedb.org)', 503);
  }
}

type Params = Record<string, string | number | undefined>;

export async function tmdb<T>(path: string, params: Params = {}, ttl = TTL.list): Promise<T> {
  if (!config.tmdbToken) throw new TmdbNotConfigured();
  const q = new URLSearchParams({ language: 'en-US' });
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') q.set(k, String(v));
  q.sort();
  const url = `${config.tmdbApiBase}${path}?${q}`;
  const r = await cached(`tmdb:${path}?${q}`, ttl, () =>
    fetchJson<T>(url, { headers: { Authorization: `Bearer ${config.tmdbToken}` }, timeoutMs: 15000 }),
  );
  return r.value;
}

// ---------------------------------------------------------------------------
// Raw TMDB shapes (only the fields we use)

interface RawItem {
  id: number;
  media_type?: string;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  original_language?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
  vote_count?: number;
  genre_ids?: number[];
}
interface RawPage {
  page: number;
  total_pages: number;
  total_results: number;
  results: RawItem[];
}
interface RawPerson {
  id: number;
  name: string;
  character?: string;
  job?: string;
  profile_path?: string | null;
}
interface RawEpisode {
  season_number: number;
  episode_number: number;
  name: string;
  overview?: string;
  air_date?: string | null;
  runtime?: number | null;
  still_path?: string | null;
  vote_average?: number;
}
interface RawProviders {
  link?: string;
  flatrate?: RawProvider[];
  free?: RawProvider[];
  ads?: RawProvider[];
  rent?: RawProvider[];
  buy?: RawProvider[];
}
interface RawProvider {
  provider_id: number;
  provider_name: string;
  logo_path?: string | null;
}
interface RawDetails extends RawItem {
  tagline?: string;
  genres?: Genre[];
  runtime?: number | null;
  episode_run_time?: number[];
  production_countries?: { iso_3166_1: string; name: string }[];
  origin_country?: string[];
  spoken_languages?: { iso_639_1: string; english_name: string }[];
  production_companies?: { name: string }[];
  status?: string;
  imdb_id?: string | null;
  homepage?: string;
  created_by?: RawPerson[];
  seasons?: {
    season_number: number;
    name: string;
    episode_count: number;
    air_date?: string | null;
    poster_path?: string | null;
    overview?: string;
  }[];
  number_of_seasons?: number;
  number_of_episodes?: number;
  last_air_date?: string;
  next_episode_to_air?: RawEpisode | null;
  external_ids?: { imdb_id?: string | null };
  credits?: { cast?: RawPerson[]; crew?: RawPerson[] };
  /** Movies use `keywords`, series use `results`. */
  keywords?: { keywords?: { id: number; name: string }[]; results?: { id: number; name: string }[] };
  videos?: { results?: (Video & { iso_639_1?: string })[] };
  similar?: RawPage;
  recommendations?: RawPage;
  'watch/providers'?: { results?: Record<string, RawProviders> };
}

// ---------------------------------------------------------------------------
// Mapping

export function toSummary(r: RawItem, fallbackType?: MediaType): MediaSummary | null {
  const type = (r.media_type ?? fallbackType) as MediaType;
  if (type !== 'movie' && type !== 'tv') return null; // multi-search also returns people
  return {
    type,
    id: r.id,
    title: (type === 'movie' ? r.title : r.name) ?? r.title ?? r.name ?? 'Untitled',
    originalTitle: (type === 'movie' ? r.original_title : r.original_name) || undefined,
    originalLanguage: r.original_language,
    overview: r.overview || undefined,
    poster: img(r.poster_path, 'w342'),
    backdrop: img(r.backdrop_path, 'w1280'),
    date: (type === 'movie' ? r.release_date : r.first_air_date) || undefined,
    rating: r.vote_count ? r.vote_average : undefined,
    votes: r.vote_count,
    genreIds: r.genre_ids,
  };
}

export function toPage(raw: RawPage, type?: MediaType): CatalogPage {
  return {
    page: raw.page,
    totalPages: Math.min(raw.total_pages, 500), // TMDB serves at most 500 pages
    totalResults: raw.total_results,
    results: raw.results.map((r) => toSummary(r, type)).filter((x): x is MediaSummary => !!x),
  };
}

const person = (p: RawPerson, role?: string): Person => ({
  id: p.id,
  name: p.name,
  role: role ?? p.character ?? p.job,
  photo: img(p.profile_path, 'w185'),
});

export const toEpisode = (e: RawEpisode): EpisodeSummary => ({
  season: e.season_number,
  episode: e.episode_number,
  name: e.name,
  overview: e.overview || undefined,
  airDate: e.air_date || undefined,
  runtime: e.runtime ?? undefined,
  still: img(e.still_path, 'w300'),
  rating: e.vote_average || undefined,
});

const providers = (list?: RawProvider[]): WatchProvider[] =>
  (list ?? []).map((p) => ({ id: p.provider_id, name: p.provider_name, logo: img(p.logo_path, 'w92') }));

export function toDetails(r: RawDetails, type: MediaType): MediaDetails {
  const base = toSummary({ ...r, media_type: type })!;
  const region = r['watch/providers']?.results?.[config.watchRegion];
  const watch: WatchAvailability | undefined = region
    ? {
        country: config.watchRegion,
        link: region.link,
        flatrate: providers(region.flatrate),
        free: providers(region.free),
        ads: providers(region.ads),
        rent: providers(region.rent),
        buy: providers(region.buy),
      }
    : undefined;
  const runtime = type === 'movie' ? (r.runtime ?? undefined) : r.episode_run_time?.[0];
  return {
    ...base,
    tagline: r.tagline || undefined,
    genres: r.genres ?? [],
    runtime: runtime || undefined,
    countries: r.production_countries?.map((c) => c.name) ?? r.origin_country ?? [],
    spokenLanguages: r.spoken_languages?.map((l) => l.english_name) ?? [],
    companies: r.production_companies?.map((c) => c.name) ?? [],
    status: r.status,
    imdbId: (r.imdb_id ?? r.external_ids?.imdb_id) || undefined,
    homepage: r.homepage || undefined,
    directors: (r.credits?.crew ?? []).filter((c) => c.job === 'Director').map((c) => person(c, 'Director')),
    creators: (r.created_by ?? []).map((c) => person(c, 'Creator')),
    cast: (r.credits?.cast ?? []).slice(0, 18).map((c) => person(c)),
    videos: (r.videos?.results ?? []).map((v) => ({
      key: v.key,
      site: v.site,
      name: v.name,
      type: v.type,
      official: v.official,
      language: v.iso_639_1,
    })),
    similar: r.similar ? toPage(r.similar, type).results.slice(0, 12) : [],
    recommendations: r.recommendations ? toPage(r.recommendations, type).results.slice(0, 12) : [],
    watch,
    seasons: r.seasons
      ?.filter((s) => s.episode_count > 0)
      .map((s) => ({
        number: s.season_number,
        name: s.name,
        episodeCount: s.episode_count,
        airDate: s.air_date || undefined,
        poster: img(s.poster_path, 'w185'),
        overview: s.overview || undefined,
      })),
    numberOfSeasons: r.number_of_seasons,
    numberOfEpisodes: r.number_of_episodes,
    lastAirDate: r.last_air_date,
    nextEpisode: r.next_episode_to_air ? toEpisode(r.next_episode_to_air) : undefined,
    basedOn: basedOn(r),
  };
}

/** Crew jobs TMDB uses for the writer of a written source. */
const SOURCE_JOBS = new Set(['Novel', 'Book', 'Short Story', 'Author', 'Novella', 'Graphic Novel']);
const SOURCE_KEYWORD =
  /^based on (novel or book|short story|stories|novella|poem|young adult novel|children's book|memoir or autobiography|manuscript|essay)$/i;

function basedOn(r: RawDetails): BasedOn | undefined {
  const crew = (r.credits?.crew ?? []).filter((c) => c.job && SOURCE_JOBS.has(c.job));
  const keywords = [...(r.keywords?.keywords ?? []), ...(r.keywords?.results ?? [])]
    .map((k) => k.name)
    .filter((k) => SOURCE_KEYWORD.test(k));
  if (!crew.length && !keywords.length) return undefined;
  const seen = new Set<number>();
  return {
    authors: crew.filter((c) => !seen.has(c.id) && seen.add(c.id)).map((c) => person(c, c.job)),
    kinds: [...new Set([...crew.map((c) => c.job!), ...keywords])],
  };
}

// ---------------------------------------------------------------------------
// API calls

export async function details(type: MediaType, id: number): Promise<MediaDetails> {
  const append = ['credits', 'videos', 'similar', 'recommendations', 'watch/providers', 'keywords'];
  if (type === 'tv') append.push('external_ids');
  const raw = await tmdb<RawDetails>(
    `/${type}/${id}`,
    // Trailers in any language plus untagged ones (TMDB filters videos by language otherwise).
    { append_to_response: append.join(','), include_video_language: 'en,null,si,ta,hi' },
    TTL.details,
  );
  return toDetails(raw, type);
}

export async function season(id: number, n: number): Promise<SeasonDetails> {
  const raw = await tmdb<{
    season_number: number;
    name: string;
    air_date?: string | null;
    poster_path?: string | null;
    overview?: string;
    episodes: RawEpisode[];
  }>(`/tv/${id}/season/${n}`, {}, TTL.details);
  return {
    number: raw.season_number,
    name: raw.name,
    airDate: raw.air_date || undefined,
    poster: img(raw.poster_path, 'w185'),
    overview: raw.overview || undefined,
    episodeCount: raw.episodes.length,
    episodes: raw.episodes.map(toEpisode),
  };
}

export async function genres(type: MediaType): Promise<Genre[]> {
  const raw = await tmdb<{ genres: Genre[] }>(`/genre/${type}/list`, {}, TTL.genres);
  return raw.genres;
}

export async function list(path: string, params: Params = {}, type?: MediaType): Promise<CatalogPage> {
  return toPage(await tmdb<RawPage>(path, params), type);
}
