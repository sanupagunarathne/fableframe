import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CINEMA_LANGUAGES, type MediaSummary, type MediaType } from '@shared/cinema.ts';
import { cinemaApi, useLoad, type CinemaApiError } from './api.ts';
import { ErrorNote, Grid, PosterCard } from './Cards.tsx';
import { useCinemaData } from './data.ts';

const SORTS = [
  { id: 'popular', label: 'Popular' },
  { id: 'newest', label: 'Newest' },
  { id: 'rating', label: 'Top rated' },
];

/** /cinema/movies and /cinema/tv: filter by several languages and genres at once. */
export function BrowseView({ type }: { type: MediaType }) {
  const [params, setParams] = useSearchParams();
  const langs = (params.get('langs') ?? '').split(',').filter(Boolean);
  const genres = (params.get('genres') ?? '').split(',').filter(Boolean).map(Number);
  const sort = SORTS.some((s) => s.id === params.get('sort')) ? params.get('sort')! : 'popular';
  const from = Number(params.get('from')) || undefined;
  const to = Number(params.get('to')) || undefined;
  const asked = params.get('asked');
  const clearYears = () => {
    const p = new URLSearchParams(params);
    p.delete('from');
    p.delete('to');
    setParams(p, { replace: true });
  };
  const genreList = useLoad(`genres:${type}`, () => cinemaApi.genres(type));

  const toggle = (key: 'langs' | 'genres', value: string) => {
    const cur = (params.get(key) ?? '').split(',').filter(Boolean);
    const next = cur.includes(value) ? cur.filter((x) => x !== value) : [...cur, value];
    const p = new URLSearchParams(params);
    if (next.length) p.set(key, next.join(','));
    else p.delete(key);
    setParams(p, { replace: true });
  };
  const filterKey = `${type}|${langs.join(',')}|${genres.join(',')}|${sort}|${from}|${to}`;
  const years =
    from && to ? (from === to ? `${from}` : `${from}–${to}`) : from ? `${from} on` : to ? `up to ${to}` : '';

  return (
    <div className="px-4 pt-6 md:px-10">
      <h1 className="text-3xl font-bold tracking-tight">{type === 'movie' ? 'Movies' : 'Series'}</h1>
      {asked && (
        <p className="mt-2 text-sm text-white/60">
          Showing filters for “{asked}”.{' '}
          <Link
            to={`/cinema/search?${new URLSearchParams({ q: asked, plain: '1' })}`}
            className="text-white underline underline-offset-2"
          >
            Search for these words instead
          </Link>
        </p>
      )}

      <div className="mt-5 space-y-3">
        <ChipGroup label="Languages (choose several)">
          {CINEMA_LANGUAGES.map((l) => (
            <Chip key={l.code} on={langs.includes(l.code)} onClick={() => toggle('langs', l.code)}>
              {l.native ?? l.name}
              {l.native && <span className="ml-1 text-xs opacity-60">{l.name}</span>}
            </Chip>
          ))}
        </ChipGroup>
        {genreList.data && (
          <ChipGroup label="Genres">
            {genreList.data.map((g) => (
              <Chip key={g.id} on={genres.includes(g.id)} onClick={() => toggle('genres', String(g.id))}>
                {g.name}
              </Chip>
            ))}
          </ChipGroup>
        )}
        {years && (
          <ChipGroup label="Years">
            <Chip on onClick={clearYears}>
              {years} ✕
            </Chip>
          </ChipGroup>
        )}
        <ChipGroup label="Sort">
          {SORTS.map((s) => (
            <Chip
              key={s.id}
              on={sort === s.id}
              onClick={() => {
                const p = new URLSearchParams(params);
                p.set('sort', s.id);
                setParams(p, { replace: true });
              }}
            >
              {s.label}
            </Chip>
          ))}
        </ChipGroup>
      </div>

      <div className="mt-8">
        {/* Remount on filter change so pages start again from 1. */}
        <Results
          key={filterKey}
          load={(page) => cinemaApi.discover(type, { langs, genres, sort, page, from, to })}
        />
      </div>
    </div>
  );
}

export function Results({ load }: { load: (page: number) => ReturnType<typeof cinemaApi.discover> }) {
  const data = useCinemaData();
  const [pages, setPages] = useState<MediaSummary[][]>([]);
  const [next, setNext] = useState(1);
  const [total, setTotal] = useState<{ pages: number; results: number } | null>(null);
  const [error, setError] = useState<CinemaApiError | null>(null);
  const [busy, setBusy] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    load(next).then(
      (r) => {
        if (!alive) return;
        setPages((p) => [...p, r.results]);
        setTotal({ pages: r.totalPages, results: r.totalResults });
        setBusy(false);
      },
      (e: CinemaApiError) => {
        if (!alive) return;
        setError(e);
        setBusy(false);
      },
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `next` drives loading; `load` changes with the parent key
  }, [next, attempt]);

  const seen = new Set<string>();
  const items = pages.flat().filter((i) => {
    const k = `${i.type}${i.id}`;
    return !seen.has(k) && (seen.add(k), true);
  });

  if (error && !items.length)
    return (
      <div className="-mx-4 md:-mx-10">
        <ErrorNote
          error={error}
          onRetry={() => {
            setError(null);
            setBusy(true);
            setAttempt((a) => a + 1);
          }}
        />
      </div>
    );
  return (
    <>
      {total && (
        <p className="mb-4 text-sm text-white/50">
          {total.results.toLocaleString()} {total.results === 1 ? 'title' : 'titles'}
        </p>
      )}
      {total && !items.length && <p className="text-white/60">Nothing found for these filters.</p>}
      <Grid>
        {items.map((item) => (
          <PosterCard
            key={`${item.type}${item.id}`}
            item={item}
            progress={(() => {
              const p = data?.latestByMedia.get(`${item.type}:${item.id}`);
              return p && !p.finished ? p.position / (p.duration || 1) : undefined;
            })()}
          />
        ))}
      </Grid>
      {busy && <p className="mt-6 text-white/50">Loading…</p>}
      {!busy && total && next < total.pages && (
        <button
          onClick={() => {
            setBusy(true);
            setNext((n) => n + 1);
          }}
          className="mx-auto mt-8 block rounded-full bg-white/10 px-6 py-2 text-sm ring-1 ring-white/20 hover:bg-white/20"
        >
          Load more
        </button>
      )}
    </>
  );
}

function ChipGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
      <span className="w-full text-xs tracking-wider text-white/40 uppercase md:w-24">
        {label.split(' (')[0]}
      </span>
      {children}
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={`rounded-full px-3 py-1 text-sm ring-1 transition ${on ? 'bg-white text-black ring-white' : 'bg-white/5 ring-white/15 hover:bg-white/15'}`}
    >
      {children}
    </button>
  );
}
