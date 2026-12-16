import { Link } from 'react-router-dom';
import { languageName, type MediaSummary } from '@shared/cinema.ts';
import { cinemaApi, useLoad } from './api.ts';
import { ErrorNote, Grid, PosterCard, Row, RowItem } from './Cards.tsx';
import { seedsOf, titlePath, useCinemaData } from './data.ts';

const day = (iso: string) => {
  const days = Math.round((new Date(iso + 'T00:00:00').getTime() - new Date().setHours(0, 0, 0, 0)) / 864e5);
  const date = new Date(iso + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  return days <= 0 ? `Today` : days === 1 ? 'Tomorrow' : days < 7 ? `In ${days} days · ${date}` : date;
};

/** Release radar and recommendations, worked out from your history and lists. */
export function ForYouView() {
  const data = useCinemaData();
  const seeds = data ? seedsOf(data) : null;
  const {
    data: fy,
    error,
    loading,
    retry,
  } = useLoad(seeds === null ? null : `fy:${seeds}`, () => cinemaApi.forYou(seeds ?? ''));

  return (
    <div className="pt-6">
      <header className="px-4 md:px-10">
        <h1 className="text-3xl font-bold tracking-tight">For you</h1>
        <p className="mt-1 max-w-2xl text-sm text-white/60">
          New episodes, upcoming releases and suggestions based on what you watch and save. Worked out on this
          computer from TMDB data; your history is not sent anywhere else.
        </p>
        {fy && (fy.profile.languages.length > 0 || fy.profile.genres.length > 0) && (
          <p className="mt-2 text-xs text-white/45">
            Your taste so far: {fy.profile.languages.map(languageName).join(', ')}
            {fy.profile.genres.length ? ` · ${fy.profile.genres.map((g) => g.name).join(', ')}` : ''}
          </p>
        )}
      </header>

      {error && (
        <div className="mt-6">
          <ErrorNote error={error} onRetry={retry} />
        </div>
      )}
      {loading && <p className="px-4 pt-10 text-white/50 md:px-10">Looking through your history…</p>}

      {fy && (
        <>
          <section className="mt-8 px-4 md:px-10">
            <h2 className="text-lg font-semibold tracking-tight md:text-xl">Release radar</h2>
            {fy.nextEpisodes.length === 0 && fy.watchlistUpcoming.length === 0 ? (
              <p className="mt-2 text-sm text-white/50">
                No new episodes or watchlist releases are scheduled yet. Series you watch and titles on your
                watchlist appear here when TMDB lists a date.
              </p>
            ) : (
              <ul className="mt-3 grid max-w-4xl gap-2 sm:grid-cols-2">
                {fy.nextEpisodes.map(({ media, episode }) => (
                  <RadarItem
                    key={`tv${media.id}`}
                    media={media}
                    when={episode.airDate!}
                    what={`S${episode.season} E${episode.episode}${episode.name ? ` · ${episode.name}` : ''}`}
                  />
                ))}
                {fy.watchlistUpcoming.map((m) => (
                  <RadarItem
                    key={`m${m.id}`}
                    media={m}
                    when={m.date!}
                    what="On your watchlist · in cinemas"
                  />
                ))}
              </ul>
            )}
          </section>

          {fy.upcoming.map((u) => (
            <Row key={u.language} title={`Coming soon in ${languageName(u.language)}`}>
              {u.items.map((m) => (
                <RowItem key={m.id}>
                  <PosterCard item={m} />
                  <div className="mt-0.5 text-[11px] text-white/45">{m.date && day(m.date)}</div>
                </RowItem>
              ))}
            </Row>
          ))}

          <section className="mt-10 px-4 md:px-10">
            <h2 className="mb-3 text-lg font-semibold tracking-tight md:text-xl">Recommended for you</h2>
            {fy.recommendations.length ? (
              <Grid>
                {fy.recommendations.map(({ media, because }) => (
                  <div key={`${media.type}${media.id}`}>
                    <PosterCard item={media} />
                    <div className="mt-0.5 line-clamp-2 text-[11px] text-white/45">Because of {because}</div>
                  </div>
                ))}
              </Grid>
            ) : (
              <p className="text-sm text-white/50">
                Watch something, or add titles to your watchlist or favorites, and suggestions appear here.
              </p>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function RadarItem({ media, when, what }: { media: MediaSummary; when: string; what: string }) {
  return (
    <li>
      <Link
        to={titlePath(media.type, media.id)}
        className="flex gap-3 rounded-lg bg-white/5 p-2 ring-1 ring-white/10 hover:bg-white/10"
      >
        <div className="aspect-[2/3] w-12 shrink-0 overflow-hidden rounded bg-white/5">
          {media.poster && (
            <img src={media.poster} alt="" loading="lazy" className="size-full object-cover" />
          )}
        </div>
        <div className="min-w-0 text-sm">
          <div className="text-xs font-semibold text-[#e5493a]">{day(when)}</div>
          <div className="truncate font-medium">{media.title}</div>
          <div className="truncate text-xs text-white/55">{what}</div>
        </div>
      </Link>
    </li>
  );
}
