import { Link } from 'react-router-dom';
import { CINEMA_LANGUAGES, type MediaSummary } from '@shared/cinema.ts';
import { cinemaApi, useLoad } from './api.ts';
import { ErrorNote, ListButton, PosterCard, Row, RowItem } from './Cards.tsx';
import { formatTime, seedsOf, titlePath, useCinemaData, watchPath, year } from './data.ts';

export function CinemaHome() {
  const home = useLoad('home', cinemaApi.home);
  const data = useCinemaData();
  const featured = home.data?.sections.flatMap((s) => s.items).find((i) => i.backdrop && i.overview);

  return (
    <div>
      {featured ? <Hero item={featured} /> : <div className="h-6" />}
      {home.error && (
        <div className="mt-6">
          <ErrorNote error={home.error} onRetry={home.retry} />
        </div>
      )}
      {home.loading && <p className="px-4 pt-10 text-white/50 md:px-10">Loading the catalog…</p>}

      {data && data.continueWatching.length > 0 && (
        <Row title="Continue watching">
          {data.continueWatching.slice(0, 20).map((p) => (
            <div key={p.key} className="w-64 shrink-0 snap-start md:w-72">
              <Link to={watchPath(p.type, p.tmdbId, p.season, p.episode)} className="group block">
                <div className="relative aspect-video overflow-hidden rounded-md bg-white/5 ring-1 ring-white/10 group-hover:ring-white/40">
                  {(p.backdrop || p.poster) && (
                    <img
                      src={p.backdrop ?? p.poster}
                      alt=""
                      loading="lazy"
                      className="size-full object-cover opacity-80"
                    />
                  )}
                  <span className="absolute inset-0 grid place-items-center text-4xl opacity-0 transition group-hover:opacity-100">
                    ▶
                  </span>
                  <div className="absolute inset-x-0 bottom-0 h-1 bg-white/20">
                    <div
                      className="h-full bg-[#e5493a]"
                      style={{ width: `${(p.position / (p.duration || 1)) * 100}%` }}
                    />
                  </div>
                </div>
                <div className="mt-2 line-clamp-1 text-sm font-medium">{p.title}</div>
                <div className="text-xs text-white/50">
                  {p.season !== undefined ? `S${p.season} · E${p.episode} ${p.episodeTitle ?? ''} · ` : ''}
                  {formatTime(p.duration - p.position)} left
                </div>
              </Link>
            </div>
          ))}
        </Row>
      )}

      {data && <ForYouRow seeds={seedsOf(data)} />}

      {home.data?.sections.map((s, i) => (
        <SectionRow key={s.id} section={s} insertLanguages={i === 1} />
      ))}

      {data && data.lists.some((l) => l.list === 'watchlist') && (
        <Row
          title="My Watchlist"
          action={
            <Link to="/cinema/list/watchlist" className="text-sm text-white/60 underline">
              All
            </Link>
          }
        >
          {data.lists
            .filter((l) => l.list === 'watchlist')
            .slice(0, 20)
            .map((l) => (
              <RowItem key={l.key}>
                <PosterCard item={l.item} />
              </RowItem>
            ))}
        </Row>
      )}
    </div>
  );
}

function SectionRow({
  section,
  insertLanguages,
}: {
  section: { id: string; title: string; type: string; items: MediaSummary[]; error?: string };
  insertLanguages: boolean;
}) {
  return (
    <>
      {section.items.length > 0 ? (
        <Row
          title={section.title}
          action={
            section.id === 'sinhala' ? (
              <Link to="/cinema/movies?langs=si&sort=newest" className="text-sm text-white/60 underline">
                All
              </Link>
            ) : undefined
          }
        >
          {section.items.map((item) => (
            <RowItem key={`${item.type}${item.id}`}>
              <PosterCard item={item} />
            </RowItem>
          ))}
        </Row>
      ) : section.error ? (
        <p className="mt-6 px-4 text-sm text-white/40 md:px-10">
          {section.title}: unavailable ({section.error})
        </p>
      ) : null}
      {insertLanguages && <LanguageStrip />}
    </>
  );
}

function LanguageStrip() {
  return (
    <section className="mt-10 px-4 md:px-10">
      <h2 className="mb-3 text-lg font-semibold tracking-tight md:text-xl">Browse by language</h2>
      <div className="flex flex-wrap gap-2">
        {CINEMA_LANGUAGES.map((l) => (
          <Link
            key={l.code}
            to={`/cinema/movies?langs=${l.code}`}
            className="rounded-full bg-white/5 px-4 py-2 text-sm ring-1 ring-white/10 hover:bg-white/15"
          >
            {l.native ? (
              <>
                <span>{l.native}</span> <span className="text-white/50">{l.name}</span>
              </>
            ) : (
              l.name
            )}
          </Link>
        ))}
      </div>
    </section>
  );
}

function Hero({ item }: { item: MediaSummary }) {
  return (
    <section className="relative -mt-[60px] h-[62vh] min-h-[420px] overflow-hidden">
      <img src={item.backdrop} alt="" className="absolute inset-0 size-full object-cover" />
      <div className="absolute inset-0 bg-gradient-to-r from-black/95 via-black/60 to-transparent" />
      <div className="absolute inset-0 bg-gradient-to-t from-[var(--color-night)] via-transparent to-transparent" />
      <div className="relative flex h-full max-w-2xl flex-col justify-end px-4 pb-12 md:px-10">
        <div className="text-xs tracking-[0.3em] text-[#e5493a] uppercase">
          {item.type === 'tv' ? 'Featured series' : 'Featured'}
        </div>
        <h1 className="mt-2 text-4xl font-bold tracking-tight md:text-6xl">{item.title}</h1>
        <div className="mt-2 text-sm text-white/60">
          {[year(item.date), item.rating ? `★ ${item.rating.toFixed(1)}` : undefined]
            .filter(Boolean)
            .join(' · ')}
        </div>
        <p className="mt-3 line-clamp-3 text-white/80">{item.overview}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link
            to={titlePath(item.type, item.id)}
            className="rounded-full bg-white px-6 py-2 text-sm font-semibold text-black hover:bg-white/85"
          >
            Details & where to watch
          </Link>
          <ListButton list="watchlist" item={item} />
        </div>
      </div>
    </section>
  );
}

/** Top recommendations from your history, when there is any. */
function ForYouRow({ seeds }: { seeds: string }) {
  const { data } = useLoad(seeds ? `fy:${seeds}` : null, () => cinemaApi.forYou(seeds));
  if (!data?.recommendations.length) return null;
  return (
    <Row
      title="Recommended for you"
      action={
        <Link to="/cinema/for-you" className="text-sm text-white/60 hover:text-white">
          More for you →
        </Link>
      }
    >
      {data.recommendations.slice(0, 20).map(({ media }) => (
        <RowItem key={`${media.type}${media.id}`}>
          <PosterCard item={media} />
        </RowItem>
      ))}
    </Row>
  );
}
