import { Link, useParams } from 'react-router-dom';
import { db } from '../db/db.ts';
import { Grid, PosterCard } from './Cards.tsx';
import { formatTime, useCinemaData, watchPath } from './data.ts';

const LISTS = {
  watchlist: 'My Watchlist',
  favorite: 'Favorites',
  continue: 'Continue Watching',
  history: 'Watch History',
  completed: 'Watched',
} as const;
type ListId = keyof typeof LISTS;

export function CinemaListView() {
  const { list = '' } = useParams();
  const data = useCinemaData();
  if (!(list in LISTS)) return <p className="p-10">Unknown list.</p>;
  const id = list as ListId;

  return (
    <div className="px-4 pt-6 md:px-10">
      <nav className="flex flex-wrap gap-2" aria-label="My lists">
        {(Object.keys(LISTS) as ListId[]).map((l) => (
          <Link
            key={l}
            to={`/cinema/list/${l}`}
            aria-current={l === id ? 'page' : undefined}
            className={`rounded-full px-3 py-1 text-sm ring-1 ${l === id ? 'bg-white text-black ring-white' : 'ring-white/15 hover:bg-white/10'}`}
          >
            {LISTS[l]}
          </Link>
        ))}
      </nav>
      <h1 className="mt-6 text-3xl font-bold tracking-tight">{LISTS[id]}</h1>
      <div className="mt-6">{data && <ListBody id={id} data={data} />}</div>
    </div>
  );
}

function ListBody({ id, data }: { id: ListId; data: NonNullable<ReturnType<typeof useCinemaData>> }) {
  if (id === 'watchlist' || id === 'favorite') {
    const rows = data.lists.filter((l) => l.list === id);
    if (!rows.length)
      return <p className="text-white/60">Nothing here yet. Use the buttons on a movie or series page.</p>;
    return (
      <Grid>
        {rows.map((r) => (
          <PosterCard key={r.key} item={r.item} />
        ))}
      </Grid>
    );
  }
  const rows =
    id === 'continue'
      ? data.continueWatching
      : id === 'completed'
        ? data.progress.filter((p) => p.finished)
        : data.progress;
  if (!rows.length) return <p className="text-white/60">Nothing watched yet.</p>;
  return (
    <>
      <ul className="max-w-3xl divide-y divide-white/10">
        {rows.map((p) => (
          <li key={p.key} className="flex items-center gap-4 py-3">
            <Link
              to={watchPath(p.type, p.tmdbId, p.season, p.episode)}
              className="flex min-w-0 flex-1 items-center gap-4"
            >
              <div className="aspect-video w-32 shrink-0 overflow-hidden rounded bg-white/5">
                {(p.backdrop ?? p.poster) && (
                  <img
                    src={p.backdrop ?? p.poster}
                    alt=""
                    loading="lazy"
                    className="size-full object-cover"
                  />
                )}
              </div>
              <div className="min-w-0">
                <div className="truncate font-medium">{p.title}</div>
                <div className="truncate text-xs text-white/50">
                  {p.season !== undefined
                    ? `S${p.season} E${p.episode}${p.episodeTitle ? ` · ${p.episodeTitle}` : ''} · `
                    : ''}
                  {p.finished ? 'Watched' : `${formatTime(p.position)} of ${formatTime(p.duration)}`} ·{' '}
                  {new Date(p.updatedAt).toLocaleDateString()} ·{' '}
                  {p.source === 'local' ? 'your file' : p.source}
                </div>
              </div>
            </Link>
            <button
              onClick={() => db.watchProgress.delete(p.key)}
              className="text-xs text-white/40 underline hover:text-white/80"
              aria-label={`Remove ${p.title} from history`}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      {id === 'history' && (
        <button
          className="mt-6 text-xs text-white/40 underline"
          onClick={async () => {
            if (confirm('Clear the whole watch history?')) await db.watchProgress.clear();
          }}
        >
          Clear watch history
        </button>
      )}
    </>
  );
}
