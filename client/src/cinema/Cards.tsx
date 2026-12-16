import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { mediaKey, type MediaSummary } from '@shared/cinema.ts';
import type { CinemaListId } from '../db/db.ts';
import { titlePath, toggleCinemaList, useCinemaData, year } from './data.ts';

/** Poster with a plain fallback when TMDB has no artwork. */
export function Poster({ src, title, className = '' }: { src?: string; title: string; className?: string }) {
  return src ? (
    <img
      src={src}
      alt=""
      loading="lazy"
      className={`aspect-[2/3] w-full rounded-md bg-white/5 object-cover ${className}`}
    />
  ) : (
    <div
      className={`grid aspect-[2/3] w-full place-items-center rounded-md bg-gradient-to-br from-white/10 to-white/[0.02] p-3 text-center text-sm text-white/60 ${className}`}
    >
      {title}
    </div>
  );
}

export function PosterCard({ item, progress }: { item: MediaSummary; progress?: number }) {
  return (
    <Link to={titlePath(item.type, item.id)} className="group block w-full" title={item.title}>
      <div className="relative overflow-hidden rounded-md ring-1 ring-white/10 transition group-hover:-translate-y-1 group-hover:ring-white/40">
        <Poster src={item.poster} title={item.title} />
        {item.rating !== undefined && item.votes !== undefined && item.votes >= 10 && (
          <span className="absolute top-1.5 left-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[11px] font-semibold text-amber-300">
            ★ {item.rating.toFixed(1)}
          </span>
        )}
        {item.type === 'tv' && (
          <span className="absolute top-1.5 right-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] tracking-wider uppercase">
            Series
          </span>
        )}
        {progress !== undefined && (
          <div className="absolute inset-x-0 bottom-0 h-1 bg-white/20">
            <div className="h-full bg-[#e5493a]" style={{ width: `${Math.max(3, progress * 100)}%` }} />
          </div>
        )}
      </div>
      <div className="mt-2 line-clamp-1 text-sm font-medium">{item.title}</div>
      <div className="text-xs text-white/50">
        {[year(item.date), item.originalLanguage?.toUpperCase()].filter(Boolean).join(' · ') || ' '}
      </div>
    </Link>
  );
}

/** Horizontally scrolling row with arrow buttons. */
export function Row({
  title,
  children,
  action,
}: {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const scroll = (dir: number) =>
    ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.85, behavior: 'smooth' });
  return (
    <section className="mt-10">
      <div className="mb-3 flex items-baseline gap-4 px-4 md:px-10">
        <h2 className="text-lg font-semibold tracking-tight md:text-xl">{title}</h2>
        {action}
        <div className="ml-auto hidden gap-1 md:flex">
          {[-1, 1].map((d) => (
            <button
              key={d}
              onClick={() => scroll(d)}
              aria-label={d < 0 ? 'Scroll left' : 'Scroll right'}
              className="grid size-8 place-items-center rounded-full bg-white/10 hover:bg-white/20"
            >
              {d < 0 ? '‹' : '›'}
            </button>
          ))}
        </div>
      </div>
      <div
        ref={ref}
        className="flex snap-x scroll-px-4 gap-3 overflow-x-auto scroll-smooth px-4 pb-2 md:scroll-px-10 [scrollbar-width:none] md:gap-4 md:px-10"
      >
        {children}
      </div>
    </section>
  );
}

export const RowItem = ({ children }: { children: React.ReactNode }) => (
  <div className="w-32 shrink-0 snap-start md:w-40">{children}</div>
);

export function Grid({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-3 gap-x-3 gap-y-6 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7">
      {children}
    </div>
  );
}

const LIST_LABELS: Record<CinemaListId, [string, string]> = {
  watchlist: ['+ My Watchlist', '✓ In Watchlist'],
  favorite: ['♡ Favorite', '♥ Favorite'],
};

export function ListButton({ list, item }: { list: CinemaListId; item: MediaSummary }) {
  const data = useCinemaData();
  const on = data?.inList(list, mediaKey(item.type, item.id)) ?? false;
  return (
    <button
      onClick={() => toggleCinemaList(list, item, !on)}
      aria-pressed={on}
      className={`rounded-full px-4 py-2 text-sm font-medium ring-1 transition ${
        on ? 'bg-white/15 ring-white/40' : 'ring-white/25 hover:bg-white/10'
      }`}
    >
      {LIST_LABELS[list][on ? 1 : 0]}
    </button>
  );
}

/** A plain-language explanation of a failed request, the technical detail, and a retry button. */
export function ErrorNote({
  error,
  onRetry,
}: {
  error: { message: string; notConfigured?: boolean; status?: number };
  onRetry?: () => void;
}) {
  if (error.notConfigured) return <SetupNote />;
  const status = error.status ?? 500;
  const summary =
    status === 0
      ? 'The Fableframe server is not responding. Check that it is still running (npm run dev), then try again.'
      : status === 429
        ? 'TMDB is limiting requests for a moment. Wait a minute, then try again.'
        : status === 404
          ? 'This title could not be found on TMDB.'
          : status >= 500 || status === 408
            ? navigator.onLine
              ? 'The movie catalogue (TMDB) could not be reached. It may be busy; try again in a moment.'
              : 'You seem to be offline. The catalogue needs the internet; your lists, history and local videos still work.'
            : 'Something went wrong while loading this page.';
  return (
    <div role="alert" className="mx-4 rounded-lg bg-red-500/15 p-4 text-sm text-red-100 md:mx-10">
      <p>{summary}</p>
      <p className="mt-1 text-xs text-red-200/70">Details: {error.message}</p>
      {onRetry && status !== 404 && (
        <button
          onClick={onRetry}
          className="mt-3 rounded-full bg-white/10 px-4 py-1.5 text-sm text-white ring-1 ring-white/20 hover:bg-white/20"
        >
          Try again
        </button>
      )}
    </div>
  );
}

/** Shown until a TMDB token is configured. */
export function SetupNote() {
  return (
    <div className="mx-4 max-w-2xl rounded-xl bg-white/5 p-6 ring-1 ring-white/10 md:mx-10">
      <h2 className="text-xl font-semibold">Connect the movie catalog</h2>
      <p className="mt-2 text-sm leading-relaxed text-white/70">
        The cinema uses The Movie Database (TMDB) for movies and series. It is free for personal use:
      </p>
      <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-white/80">
        <li>Create a free account at themoviedb.org.</li>
        <li>Open Settings → API and request an API key (personal use).</li>
        <li>
          Copy the <strong>API Read Access Token</strong> into <code className="text-amber-200">.env</code> as{' '}
          <code className="text-amber-200">TMDB_READ_TOKEN=…</code>
        </li>
        <li>Restart Fableframe.</li>
      </ol>
      <p className="mt-3 text-xs text-white/50">The token stays on this computer and is only sent to TMDB.</p>
    </div>
  );
}
