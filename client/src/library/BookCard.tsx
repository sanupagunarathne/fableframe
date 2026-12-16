import type { ListId } from '../db/db.ts';
import { Cover } from './Cover.tsx';
import { setInList, type ListEntry } from './data.ts';
import { textLang } from './ui.ts';

/**
 * One book on a shelf or in results. The heart toggles Favorites without
 * opening the book.
 */
export function BookCard({
  entry,
  lists,
  onOpen,
  onInfo,
  badge,
  percent,
}: {
  entry: ListEntry;
  lists?: Set<ListId>;
  onOpen: () => void;
  /** Shows an "about this book" button (for cards whose main action opens the reader). */
  onInfo?: () => void;
  badge?: { text: string; tone: 'good' | 'muted' };
  /** Reading progress 0..1, when started. */
  percent?: number;
}) {
  const fav = lists?.has('favorite') ?? false;
  return (
    <div className="group relative">
      <button className="w-full text-left" onClick={onOpen}>
        <Cover
          cover={entry.cover}
          title={entry.title}
          author={entry.authors[0]}
          className="transition group-hover:-translate-y-1 group-hover:shadow-xl"
        />
        <div className="mt-2 line-clamp-2 text-sm leading-snug font-medium" lang={textLang(entry.title)}>
          {entry.title}
        </div>
        <div className="line-clamp-1 text-xs text-[#5b3a21]/80" lang={textLang(entry.authors.join(' '))}>
          {entry.authors.join(', ') || 'Unknown author'}
        </div>
        {badge && (
          <div
            className={`mt-1 text-[11px] ${badge.tone === 'good' ? 'text-emerald-800' : 'text-[#5b3a21]/60'}`}
          >
            {badge.text}
          </div>
        )}
        {percent !== undefined && (
          <div
            className="mt-1.5 h-1 overflow-hidden rounded bg-[#5b3a21]/15"
            title={`${Math.round(percent * 100)}% read`}
          >
            <div className="h-full bg-[#8a5a2e]" style={{ width: `${Math.max(2, percent * 100)}%` }} />
          </div>
        )}
      </button>
      <button
        onClick={() => setInList('favorite', entry, !fav)}
        aria-pressed={fav}
        aria-label={fav ? `Remove ${entry.title} from favorites` : `Add ${entry.title} to favorites`}
        title={fav ? 'Remove from favorites' : 'Add to favorites'}
        className={`absolute top-1.5 right-1.5 grid size-8 place-items-center rounded-full bg-black/45 text-white backdrop-blur transition ${
          fav ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
        }`}
      >
        <Heart filled={fav} />
      </button>
      {onInfo && (
        <button
          onClick={onInfo}
          aria-label={`About ${entry.title}`}
          title="About this book"
          className="absolute top-11 right-1.5 grid size-8 place-items-center rounded-full bg-black/45 font-serif text-sm text-white italic opacity-0 backdrop-blur transition group-hover:opacity-100 focus-visible:opacity-100"
        >
          i
        </button>
      )}
    </div>
  );
}

export function Heart({ filled, className = 'size-4' }: { filled: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path
        d="M12 20.5s-7.5-4.6-9.4-9.3C1.3 7.9 3.4 4.5 6.8 4.5c2.1 0 3.6 1.2 5.2 3 1.6-1.8 3.1-3 5.2-3 3.4 0 5.5 3.4 4.2 6.7-1.9 4.7-9.4 9.3-9.4 9.3z"
        fill={filled ? '#e0564a' : 'none'}
        stroke={filled ? '#e0564a' : 'currentColor'}
        strokeWidth="1.8"
      />
    </svg>
  );
}

/** Responsive grid used by every shelf and result list. */
export function BookGrid({ children, shelf = false }: { children: React.ReactNode; shelf?: boolean }) {
  return (
    <div
      className={`grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 ${
        shelf ? 'rounded-b-sm border-b-[10px] border-[#6b4423] pb-4 shadow-[0_14px_0_-6px_#3a2414]' : ''
      }`}
    >
      {children}
    </div>
  );
}
