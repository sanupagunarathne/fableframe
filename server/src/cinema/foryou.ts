import type { ForYou, MediaDetails, MediaSummary, Seed, SeedRole } from '../../../shared/cinema.ts';
import * as tmdb from './tmdb.ts';

const WEIGHT: Record<SeedRole, number> = { favorite: 3, finished: 2, watching: 2, watchlist: 1 };
const key = (m: { type: string; id: number }) => `${m.type}:${m.id}`;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Release radar and recommendations from your own history. Everything is
 * computed here from TMDB data; nothing is sent anywhere except the TMDB ids.
 */
export async function forYou(seeds: Seed[]): Promise<ForYou> {
  const today = isoDay(new Date());
  // Strongest signals first; at most 12 titles are looked up.
  const ranked = [...seeds].sort((a, b) => WEIGHT[b.role] - WEIGHT[a.role]).slice(0, 12);
  const details = (
    await Promise.all(
      ranked.map((s) =>
        tmdb.details(s.type, s.id).then(
          (d) => ({ s, d }),
          () => null,
        ),
      ),
    )
  ).filter((x): x is { s: Seed; d: MediaDetails } => x !== null);
  const known = new Set(seeds.map(key));

  // --- profile: languages and genres you watch, weighted
  const langScore = new Map<string, number>();
  const genreScore = new Map<number, { name: string; score: number }>();
  for (const { s, d } of details) {
    const w = WEIGHT[s.role];
    if (d.originalLanguage) langScore.set(d.originalLanguage, (langScore.get(d.originalLanguage) ?? 0) + w);
    for (const g of d.genres)
      genreScore.set(g.id, { name: g.name, score: (genreScore.get(g.id)?.score ?? 0) + w });
  }
  const languages = [...langScore.entries()].sort((a, b) => b[1] - a[1]).map(([l]) => l);
  const genres = [...genreScore.entries()]
    .sort((a, b) => b[1].score - a[1].score)
    .slice(0, 3)
    .map(([id, g]) => ({ id, name: g.name }));

  // --- recommendations: TMDB recommendations of each seed, scored by how many seeds point at them
  const recs = new Map<string, { media: MediaSummary; score: number; because: string; best: number }>();
  for (const { s, d } of details) {
    const w = WEIGHT[s.role];
    const seedGenres = new Set(d.genres.map((g) => g.id));
    // TMDB's lists for little-known titles can be unrelated: keep those sharing a genre or language.
    // For titles with few votes TMDB has little to go on: only keep same-language suggestions then.
    const wellKnown = (d.votes ?? 0) >= 100;
    const related = (m: MediaSummary) =>
      m.originalLanguage === d.originalLanguage ||
      (wellKnown && (m.genreIds ?? []).some((g) => seedGenres.has(g)));
    const list = (d.recommendations.length ? d.recommendations : d.similar).filter(related).slice(0, 10);
    list.forEach((m, i) => {
      if (known.has(key(m))) return;
      const add = w * (1 - i / (list.length + 4));
      const cur = recs.get(key(m));
      if (!cur) recs.set(key(m), { media: m, score: add, because: d.title, best: add });
      else {
        cur.score += add;
        if (add > cur.best) Object.assign(cur, { because: d.title, best: add });
      }
    });
  }
  // Little-known titles (often Sinhala, Tamil…): suggest well-rated films in the same language and genres.
  const obscure = details.filter(({ d }) => (d.votes ?? 0) < 100 && d.originalLanguage).slice(0, 2);
  await Promise.all(
    obscure.map(async ({ s, d }) => {
      const page = await tmdb
        .list(
          `/discover/${d.type}`,
          {
            with_original_language: d.originalLanguage,
            with_genres: d.genres.map((g) => g.id).join('|') || undefined,
            sort_by: 'vote_average.desc',
            'vote_count.gte': 5,
          },
          d.type,
        )
        .catch(() => null);
      const w = WEIGHT[s.role] * 0.6;
      (page?.results ?? []).slice(0, 12).forEach((m, i) => {
        if (known.has(key(m)) || recs.has(key(m))) return;
        const add = w * (1 - i / 16);
        recs.set(key(m), { media: m, score: add, because: d.title, best: add });
      });
    }),
  );

  const recommendations = [...recs.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, 24)
    .map(({ media, because }) => ({ media, because }));

  // --- release radar
  const nextEpisodes = details
    .filter(({ s, d }) => s.type === 'tv' && d.nextEpisode?.airDate && d.nextEpisode.airDate >= today)
    .map(({ d }) => ({ media: summary(d), episode: d.nextEpisode! }))
    .sort((a, b) => a.episode.airDate!.localeCompare(b.episode.airDate!));
  const watchlistUpcoming = details
    .filter(({ s, d }) => s.role === 'watchlist' && s.type === 'movie' && d.date && d.date > today)
    .map(({ d }) => summary(d))
    .sort((a, b) => a.date!.localeCompare(b.date!));

  const in90 = isoDay(new Date(Date.now() + 90 * 864e5));
  const radarLangs = [...new Set([...languages.slice(0, 3), 'si'])].slice(0, 4);
  const upcoming = (
    await Promise.all(
      radarLangs.map(async (language) => {
        const page = await tmdb
          .list(
            '/discover/movie',
            {
              with_original_language: language,
              'primary_release_date.gte': today,
              'primary_release_date.lte': in90,
              sort_by: 'popularity.desc',
              with_genres: genres.map((g) => g.id).join('|') || undefined,
            },
            'movie',
          )
          .catch(() => null);
        return { language, items: (page?.results ?? []).filter((m) => !known.has(key(m))).slice(0, 18) };
      }),
    )
  ).filter((u) => u.items.length);

  return { nextEpisodes, watchlistUpcoming, upcoming, recommendations, profile: { languages, genres } };
}

const summary = (d: MediaDetails): MediaSummary => ({
  type: d.type,
  id: d.id,
  title: d.title,
  originalTitle: d.originalTitle,
  originalLanguage: d.originalLanguage,
  poster: d.poster,
  backdrop: d.backdrop,
  date: d.date,
  rating: d.rating,
  votes: d.votes,
  genreIds: d.genreIds,
});
