import { CINEMA_LANGUAGES, type MediaType } from './cinema.ts';

/**
 * "Intelligent search" without a language model: recognises languages,
 * genres, decades/years, movie vs series and "best"/"newest" in a plain
 * query, so "sinhala drama movies from the 90s" becomes catalogue filters.
 * Anything not recognised is kept as search words.
 */

export interface CinemaIntent {
  type?: MediaType;
  langs: string[];
  /** TMDB genre ids for the chosen type (movie ids when the type is unknown). */
  genres: number[];
  genreNames: string[];
  from?: number;
  to?: number;
  sort?: 'popular' | 'newest' | 'rating';
  /** Words that are not filters. */
  rest: string;
}

/** Canonical genres with TMDB ids for movies and series (series lack some). */
const GENRES: { name: string; words: string[]; movie: number; tv?: number }[] = [
  { name: 'Action', words: ['action'], movie: 28, tv: 10759 },
  { name: 'Adventure', words: ['adventure', 'adventures'], movie: 12, tv: 10759 },
  { name: 'Animation', words: ['animation', 'animated', 'cartoon', 'cartoons', 'anime'], movie: 16, tv: 16 },
  { name: 'Comedy', words: ['comedy', 'comedies', 'funny', 'comic'], movie: 35, tv: 35 },
  { name: 'Crime', words: ['crime', 'gangster', 'heist'], movie: 80, tv: 80 },
  { name: 'Documentary', words: ['documentary', 'documentaries'], movie: 99, tv: 99 },
  { name: 'Drama', words: ['drama', 'dramas'], movie: 18, tv: 18 },
  { name: 'Family', words: ['family', 'kids', 'children'], movie: 10751, tv: 10751 },
  { name: 'Fantasy', words: ['fantasy'], movie: 14, tv: 10765 },
  { name: 'History', words: ['history', 'historical', 'period'], movie: 36 },
  { name: 'Horror', words: ['horror', 'scary'], movie: 27 },
  { name: 'Music', words: ['music', 'musical', 'musicals'], movie: 10402 },
  { name: 'Mystery', words: ['mystery', 'mysteries', 'detective'], movie: 9648, tv: 9648 },
  { name: 'Romance', words: ['romance', 'romantic', 'love'], movie: 10749 },
  { name: 'Science Fiction', words: ['sci-fi', 'scifi', 'science-fiction'], movie: 878, tv: 10765 },
  { name: 'Thriller', words: ['thriller', 'thrillers', 'suspense'], movie: 53 },
  { name: 'War', words: ['war'], movie: 10752, tv: 10768 },
  { name: 'Western', words: ['western', 'westerns'], movie: 37, tv: 37 },
];

const LANG_WORDS = new Map<string, string>();
for (const l of CINEMA_LANGUAGES) {
  LANG_WORDS.set(l.name.toLowerCase(), l.code);
  if (l.native) LANG_WORDS.set(l.native.toLowerCase(), l.code);
}
for (const [w, c] of [
  ['sinhalese', 'si'],
  ['lankan', 'si'],
  ['sri-lankan', 'si'],
  ['bollywood', 'hi'],
  ['kollywood', 'ta'],
  ['tollywood', 'te'],
  ['mollywood', 'ml'],
  ['k-drama', 'ko'],
  ['kdrama', 'ko'],
  ['american', 'en'],
  ['british', 'en'],
  ['hollywood', 'en'],
  ['french', 'fr'],
  ['spanish', 'es'],
  ['german', 'de'],
  ['italian', 'it'],
  ['chinese', 'zh'],
  ['japanese', 'ja'],
  ['korean', 'ko'],
  ['turkish', 'tr'],
  ['thai', 'th'],
] as const)
  LANG_WORDS.set(w, c);

const MOVIE_WORDS = new Set(['movie', 'movies', 'film', 'films', 'cinema']);
const TV_WORDS = new Set(['series', 'show', 'shows', 'tv', 'teledrama', 'teledramas', 'k-drama', 'kdrama']);
const FILLER = new Set(
  'show me find some any a an the of in from with and to i want watch watching good great language languages made era years year please for'.split(
    ' ',
  ),
);
const NUMBER_DECADES: Record<string, number> = {
  twenties: 1920,
  thirties: 1930,
  forties: 1940,
  fifties: 1950,
  sixties: 1960,
  seventies: 1970,
  eighties: 1980,
  nineties: 1990,
};

export function parseCinemaQuery(input: string, now = new Date()): CinemaIntent {
  const intent: CinemaIntent = { langs: [], genres: [], genreNames: [], rest: '' };
  // "science fiction", "top rated", "sri lankan" → single tokens.
  const text = input
    .toLowerCase()
    .replace(/science fiction/g, 'science-fiction')
    .replace(/sri lankan/g, 'sri-lankan')
    .replace(/(top|highest|best)[ -]rated/g, 'top-rated')
    .replace(/k drama/g, 'k-drama');
  const tokens = text.split(/[\s,]+/).filter(Boolean);
  const rest: string[] = [];
  const genreHits: (typeof GENRES)[number][] = [];

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    const next = tokens[i + 1];
    const decade = /^(?:(1[89]|20)?(\d)0)'?s$/.exec(t);
    if (decade) {
      const century = decade[1] ? Number(decade[1]) * 100 : Number(decade[2]) >= 3 ? 1900 : 2000;
      intent.from = century + Number(decade[2]) * 10;
      intent.to = intent.from + 9;
    } else if (t in NUMBER_DECADES) {
      intent.from = NUMBER_DECADES[t];
      intent.to = intent.from! + 9;
    } else if (/^(19|20)\d\d$/.test(t)) {
      const y = Number(t);
      const prev = tokens[i - 1];
      if (prev === 'after' || prev === 'since') intent.from = y + (prev === 'after' ? 1 : 0);
      else if (prev === 'before') intent.to = y - 1;
      else if (prev === 'and' && intent.from !== undefined && intent.to === undefined) intent.to = y;
      else intent.from = intent.to = y;
      if (prev === 'between') intent.to = undefined;
    } else if (['after', 'since', 'before', 'between'].includes(t) && next && /^(19|20)\d\d$/.test(next)) {
      // handled with the year
    } else if (t === 'new' || t === 'newest' || t === 'latest' || t === 'recent') {
      intent.sort = 'newest';
      if (t !== 'newest') intent.from ??= now.getFullYear() - 1;
    } else if (
      t === 'top-rated' ||
      t === 'best' ||
      t === 'top' ||
      t === 'acclaimed' ||
      t === 'classic' ||
      t === 'classics'
    ) {
      intent.sort = 'rating';
      if (t.startsWith('classic')) intent.to ??= 1989;
    } else if (t === 'popular' || t === 'trending') {
      intent.sort = 'popular';
    } else if (LANG_WORDS.has(t)) {
      const c = LANG_WORDS.get(t)!;
      if (!intent.langs.includes(c)) intent.langs.push(c);
      if (t === 'k-drama' || t === 'kdrama') intent.type = 'tv';
    } else if (MOVIE_WORDS.has(t)) {
      intent.type ??= 'movie';
    } else if (TV_WORDS.has(t)) {
      intent.type = 'tv';
    } else {
      const g = GENRES.find((x) => x.words.includes(t));
      if (g) genreHits.push(g);
      else if (!FILLER.has(t)) rest.push(t);
    }
  }
  const type = intent.type ?? 'movie';
  for (const g of genreHits) {
    const id = type === 'tv' ? g.tv : g.movie;
    if (id !== undefined && !intent.genres.includes(id)) intent.genres.push(id);
    if (!intent.genreNames.includes(g.name)) intent.genreNames.push(g.name);
  }
  intent.rest = rest.join(' ');
  return intent;
}

/** True when the query was understood entirely as filters (no title words left). */
export const isFilterOnly = (i: CinemaIntent) =>
  !i.rest && (i.langs.length > 0 || i.genres.length > 0 || i.from !== undefined || i.to !== undefined);

export function describeIntent(i: CinemaIntent, langName: (c: string) => string | undefined): string {
  const parts = [
    ...i.langs.map((l) => langName(l) ?? l),
    ...i.genreNames,
    i.type === 'tv' ? 'series' : 'movies',
    i.from !== undefined && i.to !== undefined
      ? i.from === i.to
        ? `from ${i.from}`
        : `from ${i.from}–${i.to}`
      : i.from !== undefined
        ? `from ${i.from} on`
        : i.to !== undefined
          ? `up to ${i.to}`
          : '',
    i.sort === 'rating' ? '· top rated' : i.sort === 'newest' ? '· newest first' : '',
  ];
  return parts.filter(Boolean).join(' ');
}

/** Book searches: "novels by Martin Wickramasinghe" → an author search. */
export function parseBookQuery(input: string): { q: string; by?: 'author' | 'subject' } {
  const m = /^(?:(?:books?|novels?|stories|poems?|works?|writings?)\s+)?(?:written\s+)?by\s+(.+)$/i.exec(
    input.trim(),
  );
  if (m) return { q: m[1]!.trim(), by: 'author' };
  const about = /^(?:books?|novels?|stories)\s+(?:about|on)\s+(.+)$/i.exec(input.trim());
  if (about) return { q: about[1]!.trim(), by: 'subject' };
  return { q: input.trim() };
}
