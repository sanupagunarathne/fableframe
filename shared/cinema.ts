/**
 * Cinema types shared by the backend and frontend.
 *
 * The brief separates four things that must never be confused:
 *  1. catalog information (TMDB: titles, people, artwork),
 *  2. release information (TMDB release dates),
 *  3. streaming availability (TMDB "watch providers", data by JustWatch),
 *  4. actual playable media (the media provider engine: StreamSource).
 * Only (4) can be played in Fableframe.
 */

export type MediaType = 'movie' | 'tv';

/** A movie or series in a list or search result. */
export interface MediaSummary {
  type: MediaType;
  id: number;
  title: string;
  originalTitle?: string;
  originalLanguage?: string;
  overview?: string;
  poster?: string;
  backdrop?: string;
  /** Release date (movie) or first air date (series), YYYY-MM-DD. */
  date?: string;
  /** TMDB user rating 0–10 and vote count. */
  rating?: number;
  votes?: number;
  genreIds?: number[];
}

export interface Person {
  id: number;
  name: string;
  role?: string;
  photo?: string;
}

export interface Video {
  key: string;
  site: 'YouTube' | 'Vimeo' | string;
  name: string;
  type: string;
  official: boolean;
  language?: string;
}

export interface WatchProvider {
  id: number;
  name: string;
  logo?: string;
}

/** Where a title can be watched in one country (not playable in Fableframe). */
export interface WatchAvailability {
  country: string;
  /** TMDB page that links to the services (required attribution: JustWatch). */
  link?: string;
  flatrate: WatchProvider[];
  free: WatchProvider[];
  ads: WatchProvider[];
  rent: WatchProvider[];
  buy: WatchProvider[];
}

export interface MediaDetails extends MediaSummary {
  tagline?: string;
  genres: { id: number; name: string }[];
  /** Minutes (movie) or typical episode length (series). */
  runtime?: number;
  countries: string[];
  spokenLanguages: string[];
  companies: string[];
  status?: string;
  imdbId?: string;
  homepage?: string;
  directors: Person[];
  /** Series creators. */
  creators: Person[];
  cast: Person[];
  videos: Video[];
  similar: MediaSummary[];
  recommendations: MediaSummary[];
  watch?: WatchAvailability;
  /** Series only. */
  seasons?: SeasonSummary[];
  numberOfSeasons?: number;
  numberOfEpisodes?: number;
  lastAirDate?: string;
  nextEpisode?: EpisodeSummary;
  /** Written source, when TMDB credits one (crew "Novel", "Book"…) or tags it "based on …". */
  basedOn?: BasedOn;
}

export interface BasedOn {
  /** Writers of the source, as credited by TMDB. */
  authors: Person[];
  /** e.g. "Novel", "Short Story", or the keyword ("based on novel or book"). */
  kinds: string[];
}

/** A screen adaptation found for a book. */
export interface Adaptation {
  media: MediaSummary;
  /**
   * confirmed: TMDB credits the book's author as the source writer;
   * likely: same title and TMDB says it is based on a book (by someone else or unnamed);
   * possible: same title only.
   */
  confidence: 'confirmed' | 'likely' | 'possible';
  basis: string;
}

export interface SeasonSummary {
  number: number;
  name: string;
  episodeCount: number;
  airDate?: string;
  poster?: string;
  overview?: string;
}

export interface EpisodeSummary {
  season: number;
  episode: number;
  name: string;
  overview?: string;
  airDate?: string;
  runtime?: number;
  still?: string;
  rating?: number;
}

export interface SeasonDetails extends SeasonSummary {
  episodes: EpisodeSummary[];
}

export interface Genre {
  id: number;
  name: string;
}

export interface CatalogPage {
  results: MediaSummary[];
  page: number;
  totalPages: number;
  totalResults: number;
}

export interface CinemaHome {
  sections: { id: string; title: string; type: MediaType; items: MediaSummary[]; error?: string }[];
}

/** What you have done with a title, sent to build "For you" (from local history and lists). */
export type SeedRole = 'favorite' | 'finished' | 'watching' | 'watchlist';
export interface Seed {
  type: MediaType;
  id: number;
  role: SeedRole;
}

export interface ForYou {
  /** Next episodes of series you watch or follow, soonest first. */
  nextEpisodes: { media: MediaSummary; episode: EpisodeSummary }[];
  /** Titles on your watchlist that are not released yet. */
  watchlistUpcoming: MediaSummary[];
  /** Upcoming movies in the languages you watch most. */
  upcoming: { language: string; items: MediaSummary[] }[];
  /** Recommended titles, with the title that led to each. */
  recommendations: { media: MediaSummary; because: string }[];
  /** Languages and genres inferred from your history (shown so you can see why). */
  profile: { languages: string[]; genres: { id: number; name: string }[] };
}

// ---------------------------------------------------------------------------
// Media provider engine

export type StreamKind =
  /** A direct video file (MP4/WebM/Ogg) the browser can play. */
  | 'file'
  /** An HLS playlist. */
  | 'hls'
  /** An official embedded player (YouTube), e.g. trailers. */
  | 'youtube';

export interface SubtitleTrack {
  /** URL serving WebVTT. */
  url: string;
  language?: string;
  label: string;
}

/** One verified, playable source. */
export interface StreamSource {
  provider: string;
  providerName: string;
  kind: StreamKind;
  url: string;
  /** What this stream is: the full title, or only a trailer/clip. */
  content: 'full' | 'trailer' | 'clip';
  label: string;
  quality?: string;
  sizeBytes?: number;
  mime?: string;
  subtitles: SubtitleTrack[];
  /** Audio languages, only when the source states them. */
  audioLanguages?: string[];
  license?: string;
  attribution?: string;
  pageUrl?: string;
}

/** A match that exists but cannot be played in the app (e.g. unclear licence). */
export interface ExternalMatch {
  provider: string;
  providerName: string;
  label: string;
  url: string;
  reason: string;
}

export interface StreamResponse {
  streams: StreamSource[];
  external: ExternalMatch[];
  providers: { id: string; name: string; ok: boolean; count: number; error?: string }[];
}

/** What a media provider is told about the title it should look for. */
export interface StreamQuery {
  type: MediaType;
  tmdbId: number;
  title: string;
  originalTitle?: string;
  year?: number;
  imdbId?: string;
  season?: number;
  episode?: number;
  videos?: Video[];
}

/** Languages offered as filters (ISO 639-1, as TMDB uses). Others can be searched too. */
export const CINEMA_LANGUAGES: { code: string; name: string; native?: string }[] = [
  { code: 'si', name: 'Sinhala', native: 'සිංහල' },
  { code: 'en', name: 'English' },
  { code: 'ta', name: 'Tamil', native: 'தமிழ்' },
  { code: 'hi', name: 'Hindi', native: 'हिन्दी' },
  { code: 'te', name: 'Telugu', native: 'తెలుగు' },
  { code: 'ml', name: 'Malayalam', native: 'മലയാളം' },
  { code: 'kn', name: 'Kannada', native: 'ಕನ್ನಡ' },
  { code: 'bn', name: 'Bengali', native: 'বাংলা' },
  { code: 'ko', name: 'Korean', native: '한국어' },
  { code: 'ja', name: 'Japanese', native: '日本語' },
  { code: 'zh', name: 'Chinese', native: '中文' },
  { code: 'fr', name: 'French', native: 'Français' },
  { code: 'es', name: 'Spanish', native: 'Español' },
  { code: 'de', name: 'German', native: 'Deutsch' },
  { code: 'it', name: 'Italian', native: 'Italiano' },
  { code: 'pt', name: 'Portuguese', native: 'Português' },
  { code: 'tr', name: 'Turkish', native: 'Türkçe' },
  { code: 'th', name: 'Thai', native: 'ไทย' },
];

export const languageName = (code?: string) =>
  CINEMA_LANGUAGES.find((l) => l.code === code)?.name ??
  (code ? (new Intl.DisplayNames(['en'], { type: 'language' }).of(code) ?? code) : undefined);

export const mediaKey = (type: MediaType, id: number) => `${type}:${id}`;
export const episodeKey = (id: number, season: number, episode: number) => `tv:${id}:${season}:${episode}`;
