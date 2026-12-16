import { useGoTo } from '../world/useGoTo.ts';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  episodeKey,
  languageName,
  mediaKey,
  type MediaDetails,
  type MediaType,
  type WatchProvider,
} from '@shared/cinema.ts';
import { db } from '../db/db.ts';
import { cinemaApi, useLoad } from './api.ts';
import { ErrorNote, ListButton, PosterCard, Row, RowItem } from './Cards.tsx';
import { formatTime, useCinemaData, watchPath, year } from './data.ts';

export function TitleView({ type }: { type: MediaType }) {
  const id = Number(useParams().id);
  const details = useLoad(Number.isInteger(id) ? `${type}:${id}` : null, () => cinemaApi.details(type, id));
  if (details.error)
    return (
      <div className="pt-8">
        <ErrorNote error={details.error} onRetry={details.retry} />
      </div>
    );
  if (!details.data) return <p className="px-4 pt-10 text-white/50 md:px-10">Loading…</p>;
  return <Title d={details.data} key={`${type}${id}`} />;
}

function Title({ d }: { d: MediaDetails }) {
  const data = useCinemaData();
  const streams = useLoad(`streams:${d.type}:${d.id}`, () => cinemaApi.streams(d.type, d.id));
  const full = streams.data?.streams.filter((s) => s.content === 'full') ?? [];
  const trailers = streams.data?.streams.filter((s) => s.content !== 'full') ?? [];
  const latest = data?.latestByMedia.get(mediaKey(d.type, d.id));
  const people = d.type === 'movie' ? d.directors : d.creators;

  const facts: [string, string | undefined][] = [
    ['Original title', d.originalTitle && d.originalTitle !== d.title ? d.originalTitle : undefined],
    ['Original language', languageName(d.originalLanguage)],
    [d.type === 'movie' ? 'Released' : 'First aired', d.date],
    ['Runtime', d.runtime ? `${d.runtime} min${d.type === 'tv' ? ' per episode' : ''}` : undefined],
    ['Seasons', d.numberOfSeasons ? `${d.numberOfSeasons} (${d.numberOfEpisodes} episodes)` : undefined],
    ['Status', d.status],
    ['Country', d.countries.join(', ') || undefined],
    ['Spoken languages', d.spokenLanguages.join(', ') || undefined],
    ['Production', d.companies.slice(0, 4).join(', ') || undefined],
    [d.type === 'movie' ? 'Director' : 'Created by', people.map((p) => p.name).join(', ') || undefined],
  ];

  return (
    <div>
      <section className="relative -mt-[60px] min-h-[520px] overflow-hidden">
        {d.backdrop && (
          <img src={d.backdrop} alt="" className="absolute inset-0 size-full object-cover opacity-50" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[var(--color-night)] via-[var(--color-night)]/70 to-black/40" />
        <div className="relative flex flex-col gap-6 px-4 pt-24 pb-8 md:flex-row md:px-10 md:pt-28">
          <div className="w-40 shrink-0 md:w-56">
            {d.poster && (
              <img src={d.poster} alt="" className="w-full rounded-lg shadow-2xl ring-1 ring-white/15" />
            )}
          </div>
          <div className="max-w-3xl">
            <h1 className="text-3xl font-bold tracking-tight md:text-5xl">{d.title}</h1>
            <div className="mt-2 flex flex-wrap gap-x-3 text-sm text-white/60">
              {year(d.date) && <span>{year(d.date)}</span>}
              {d.runtime && <span>{d.runtime} min</span>}
              {d.rating !== undefined && (
                <span className="text-amber-300">
                  ★ {d.rating.toFixed(1)}{' '}
                  <span className="text-white/40">({d.votes?.toLocaleString()} votes, TMDB)</span>
                </span>
              )}
            </div>
            {d.genres.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {d.genres.map((g) => (
                  <Link
                    key={g.id}
                    to={`/cinema/${d.type === 'movie' ? 'movies' : 'tv'}?genres=${g.id}`}
                    className="rounded-full bg-white/10 px-3 py-0.5 text-xs hover:bg-white/20"
                  >
                    {g.name}
                  </Link>
                ))}
              </div>
            )}
            {d.tagline && <p className="mt-4 text-white/60 italic">{d.tagline}</p>}
            {d.overview && <p className="mt-3 leading-relaxed text-white/85">{d.overview}</p>}
            {d.basedOn && <BasedOnNote d={d} />}

            <div className="mt-6 flex flex-wrap gap-2">
              {d.type === 'movie' && (
                <Link
                  to={watchPath('movie', d.id)}
                  className="rounded-full bg-white px-6 py-2 text-sm font-semibold text-black hover:bg-white/85"
                >
                  ▶ {latest && !latest.finished ? `Resume at ${formatTime(latest.position)}` : 'Watch'}
                </Link>
              )}
              {d.type === 'tv' && latest && (
                <Link
                  to={watchPath('tv', d.id, latest.season, latest.episode)}
                  className="rounded-full bg-white px-6 py-2 text-sm font-semibold text-black hover:bg-white/85"
                >
                  ▶ {latest.finished ? 'Watch again' : 'Continue'} S{latest.season} E{latest.episode}
                </Link>
              )}
              <ListButton list="watchlist" item={d} />
              <ListButton list="favorite" item={d} />
            </div>
            <Availability
              loading={streams.loading}
              fullCount={full.length}
              d={d}
              external={streams.data?.external ?? []}
            />
          </div>
        </div>
      </section>

      <div className="grid gap-10 px-4 md:grid-cols-[1fr_320px] md:px-10">
        <div className="min-w-0">
          {d.type === 'tv' && d.seasons && d.seasons.length > 0 && <Seasons d={d} />}
          {trailers.length > 0 && (
            <section className="mt-8">
              <h2 className="mb-3 text-xl font-semibold">Trailers & clips</h2>
              <div className="flex gap-3 overflow-x-auto pb-2">
                {trailers.map((t) => {
                  const key = t.url.split('/').pop();
                  return (
                    <Link
                      key={t.url}
                      to={`${watchPath(d.type, d.id)}${d.type === 'tv' ? '?' : '?'}trailer=${key}`}
                      className="group w-64 shrink-0"
                    >
                      <div className="relative aspect-video overflow-hidden rounded-md ring-1 ring-white/10">
                        <img
                          src={`https://i.ytimg.com/vi/${key}/hqdefault.jpg`}
                          alt=""
                          loading="lazy"
                          className="size-full object-cover"
                        />
                        <span className="absolute inset-0 grid place-items-center bg-black/30 text-3xl group-hover:bg-black/10">
                          ▶
                        </span>
                      </div>
                      <div className="mt-1 line-clamp-2 text-xs text-white/70">{t.label}</div>
                    </Link>
                  );
                })}
              </div>
            </section>
          )}
          {d.cast.length > 0 && (
            <section className="mt-8">
              <h2 className="mb-3 text-xl font-semibold">Cast</h2>
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
                {d.cast.map((c) => (
                  <div key={c.id + (c.role ?? '')} className="text-sm">
                    <div className="aspect-[2/3] overflow-hidden rounded-md bg-white/5">
                      {c.photo && (
                        <img src={c.photo} alt="" loading="lazy" className="size-full object-cover" />
                      )}
                    </div>
                    <div className="mt-1 line-clamp-1 font-medium">{c.name}</div>
                    <div className="line-clamp-1 text-xs text-white/50">{c.role}</div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
        <aside className="md:pt-8">
          <dl className="grid gap-3 text-sm">
            {facts
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs tracking-wider text-white/40 uppercase">{k}</dt>
                  <dd className="text-white/85">{v}</dd>
                </div>
              ))}
          </dl>
          <WhereToWatch d={d} />
        </aside>
      </div>

      {d.recommendations.length > 0 && (
        <Row title="You might also like">
          {d.recommendations.map((i) => (
            <RowItem key={i.id}>
              <PosterCard item={i} />
            </RowItem>
          ))}
        </Row>
      )}
      {d.similar.length > 0 && (
        <Row title={d.type === 'movie' ? 'Similar movies' : 'Similar series'}>
          {d.similar.map((i) => (
            <RowItem key={i.id}>
              <PosterCard item={i} />
            </RowItem>
          ))}
        </Row>
      )}
    </div>
  );
}

/** Says plainly whether the title can be played in Fableframe. */
function Availability({
  loading,
  fullCount,
  d,
  external,
}: {
  loading: boolean;
  fullCount: number;
  d: MediaDetails;
  external: { label: string; url: string; reason: string }[];
}) {
  if (loading) return <p className="mt-4 text-xs text-white/40">Checking playable sources…</p>;
  return (
    <div className="mt-4 max-w-xl text-sm">
      {fullCount > 0 ? (
        <p className="text-emerald-300">
          ✓ Playable here from {fullCount === 1 ? 'a verified source' : `${fullCount} verified sources`}{' '}
          (public domain / open licence).
        </p>
      ) : (
        <p className="text-white/60">
          {d.type === 'movie'
            ? 'No free, openly licensed copy was found. '
            : 'Series play from your own video files. '}
          You can play a video file from this computer
          {d.watch && (d.watch.flatrate.length || d.watch.free.length || d.watch.rent.length)
            ? ', or see where to watch it below.'
            : '.'}
        </p>
      )}
      {external.length > 0 && (
        <ul className="mt-2 space-y-1 text-xs text-white/50">
          {external.slice(0, 3).map((e) => (
            <li key={e.url}>
              <a href={e.url} target="_blank" rel="noreferrer noopener" className="underline">
                {e.label} ↗
              </a>{' '}
              — {e.reason}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function WhereToWatch({ d }: { d: MediaDetails }) {
  const w = d.watch;
  const groups: [string, WatchProvider[]][] = w
    ? [
        ['Stream', w.flatrate],
        ['Free', w.free],
        ['With ads', w.ads],
        ['Rent', w.rent],
        ['Buy', w.buy],
      ]
    : [];
  const any = groups.some(([, l]) => l.length);
  return (
    <section className="mt-8 rounded-lg bg-white/5 p-4 ring-1 ring-white/10">
      <h2 className="text-sm font-semibold">Where to watch{w ? ` (${w.country})` : ''}</h2>
      {!any ? (
        <p className="mt-2 text-xs text-white/50">No streaming services are listed for your country.</p>
      ) : (
        <div className="mt-3 space-y-3">
          {groups
            .filter(([, l]) => l.length)
            .map(([label, list]) => (
              <div key={label}>
                <div className="text-xs text-white/40">{label}</div>
                <div className="mt-1 flex flex-wrap gap-2">
                  {list.map((p) => (
                    <span
                      key={p.id}
                      title={p.name}
                      className="flex items-center gap-1.5 rounded bg-black/30 py-1 pr-2 pl-1 text-xs"
                    >
                      {p.logo && <img src={p.logo} alt="" className="size-6 rounded" />}
                      {p.name}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          {w?.link && (
            <a href={w.link} target="_blank" rel="noreferrer noopener" className="block text-xs underline">
              Open on TMDB ↗
            </a>
          )}
        </div>
      )}
      <p className="mt-3 text-[10px] text-white/35">
        Availability data by JustWatch, via TMDB. Not playable in Fableframe.
      </p>
    </section>
  );
}

function Seasons({ d }: { d: MediaDetails }) {
  const data = useCinemaData();
  const seasons = d.seasons!;
  const latest = data?.latestByMedia.get(mediaKey('tv', d.id));
  const [n, setN] = useState(
    latest?.season ?? seasons.find((s) => s.number > 0)?.number ?? seasons[0]!.number,
  );
  const season = useLoad(`season:${d.id}:${n}`, () => cinemaApi.season(d.id, n));
  const progress = new Map(
    (data?.progress ?? []).filter((p) => p.mediaKey === mediaKey('tv', d.id)).map((p) => [p.key, p]),
  );
  return (
    <section className="mt-8">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h2 className="text-xl font-semibold">Episodes</h2>
        <select
          value={n}
          onChange={(e) => setN(Number(e.target.value))}
          aria-label="Season"
          className="rounded-full bg-white/10 px-3 py-1 text-sm ring-1 ring-white/20"
        >
          {seasons.map((s) => (
            <option key={s.number} value={s.number} className="bg-black">
              {s.name} ({s.episodeCount})
            </option>
          ))}
        </select>
      </div>
      {season.error && <p className="text-sm text-red-300">{season.error.message}</p>}
      {season.loading && <p className="text-sm text-white/50">Loading episodes…</p>}
      <ol className="space-y-2">
        {season.data?.episodes.map((e) => {
          const p = progress.get(episodeKey(d.id, e.season, e.episode));
          const aired = !e.airDate || e.airDate <= new Date().toISOString().slice(0, 10);
          return (
            <li key={e.episode}>
              <Link
                to={watchPath('tv', d.id, e.season, e.episode)}
                className="flex gap-4 rounded-lg p-2 hover:bg-white/5"
              >
                <div className="relative aspect-video w-36 shrink-0 overflow-hidden rounded bg-white/5 md:w-44">
                  {e.still && <img src={e.still} alt="" loading="lazy" className="size-full object-cover" />}
                  {p && (
                    <div className="absolute inset-x-0 bottom-0 h-1 bg-white/20">
                      <div
                        className="h-full bg-[#e5493a]"
                        style={{ width: `${p.finished ? 100 : (p.position / (p.duration || 1)) * 100}%` }}
                      />
                    </div>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="font-medium">
                    {e.episode}. {e.name}{' '}
                    {p?.finished && <span className="text-xs text-emerald-300">✓ watched</span>}
                  </div>
                  <div className="text-xs text-white/50">
                    {[
                      e.airDate ? (aired ? e.airDate : `Airs ${e.airDate}`) : undefined,
                      e.runtime ? `${e.runtime} min` : undefined,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                  {e.overview && <p className="mt-1 line-clamp-2 text-sm text-white/70">{e.overview}</p>}
                </div>
              </Link>
            </li>
          );
        })}
      </ol>
      {latest && (
        <button
          className="mt-3 text-xs text-white/40 underline"
          onClick={async () => {
            if (confirm(`Clear the watch history of “${d.title}”?`))
              await db.watchProgress.where('mediaKey').equals(mediaKey('tv', d.id)).delete();
          }}
        >
          Clear watch history for this series
        </button>
      )}
    </section>
  );
}

/** The written source TMDB credits, with a way into the library to find it. */
function BasedOnNote({ d }: { d: MediaDetails }) {
  const goTo = useGoTo();
  const b = d.basedOn!;
  const kind = (b.authors[0]?.role ?? 'book').toLowerCase().replace('author', 'book');
  // Sinhala films often carry the Sinhala title after the English one: search with that.
  const sinhala = d.originalTitle?.split(/\s+[-–—]\s+/).find((p) => /[\u0D80-\u0DFF]/.test(p));
  const q = sinhala ?? (d.originalLanguage !== 'en' && d.originalTitle ? d.originalTitle : d.title);
  const go = (path: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    goTo('to-library', path);
  };
  const titleSearch = `/library/search?${new URLSearchParams({ q, lang: 'all', by: 'title' })}`;
  const author = b.authors[0]?.name;
  const authorSearch =
    author && `/library/search?${new URLSearchParams({ q: author, lang: 'all', by: 'author' })}`;
  return (
    <p className="mt-3 text-sm text-white/75">
      {b.authors.length ? (
        <>
          Based on the {kind} by {b.authors.map((a) => a.name).join(', ')}.
        </>
      ) : (
        <>Based on a book.</>
      )}{' '}
      <a href={titleSearch} onClick={go(titleSearch)} className="text-white underline underline-offset-2">
        Find the book in the Library
      </a>
      {authorSearch && (
        <>
          {' · '}
          <a
            href={authorSearch}
            onClick={go(authorSearch)}
            className="text-white underline underline-offset-2"
          >
            More by {author}
          </a>
        </>
      )}
    </p>
  );
}
