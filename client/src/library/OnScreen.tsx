import { cinemaApi, useLoad } from '../cinema/api.ts';
import { titlePath, year } from '../cinema/data.ts';
import { useGoTo } from '../world/useGoTo.ts';
import { textLang } from './ui.ts';

/**
 * Films and series made from this book (TMDB). Confirmed means TMDB credits
 * the book's author as the source; same-title matches are kept apart.
 */
export function OnScreen({ title, authors }: { title: string; authors: string[] }) {
  const goTo = useGoTo();
  const key = `${title}|${authors.join('|')}`;
  const { data, loading } = useLoad(key, () => cinemaApi.adaptations(title, authors));
  if (loading)
    return <p className="mt-6 animate-pulse text-xs opacity-60">Looking for screen adaptations…</p>;
  // Not configured (no TMDB token) or unavailable: say nothing rather than guess.
  if (!data) return null;
  const sure = data.items.filter((a) => a.confidence !== 'possible');
  const maybe = data.items.filter((a) => a.confidence === 'possible');
  if (!sure.length && !maybe.length) return null;

  const card = (a: (typeof data.items)[number]) => (
    <li key={`${a.media.type}${a.media.id}`}>
      <a
        href={titlePath(a.media.type, a.media.id)}
        onClick={(e) => {
          e.preventDefault();
          goTo('to-cinema', titlePath(a.media.type, a.media.id));
        }}
        className="flex gap-3 rounded-lg bg-white/50 p-2 hover:bg-white/80"
        title={a.basis}
      >
        <div className="aspect-[2/3] w-12 shrink-0 overflow-hidden rounded bg-[#3a2414]/15">
          {a.media.poster && (
            <img src={a.media.poster} alt="" loading="lazy" className="size-full object-cover" />
          )}
        </div>
        <div className="min-w-0 text-sm">
          <div className="font-medium" lang={textLang(a.media.title)}>
            {a.media.title}
          </div>
          <div className="text-xs opacity-70">
            {a.media.type === 'tv' ? 'Series' : 'Film'}
            {year(a.media.date) ? ` · ${year(a.media.date)}` : ''}
          </div>
          <div className="text-[11px] opacity-60">{a.basis}</div>
        </div>
      </a>
    </li>
  );

  return (
    <section className="mt-6">
      <h3 className="mb-2 text-sm font-semibold">On screen</h3>
      {sure.length > 0 && <ul className="grid gap-2">{sure.map(card)}</ul>}
      {maybe.length > 0 && (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer text-xs opacity-70">
            {maybe.length} more with the same title (not confirmed)
          </summary>
          <ul className="mt-2 grid gap-2">{maybe.map(card)}</ul>
        </details>
      )}
      <p className="mt-2 text-[11px] opacity-50">Film information from TMDB.</p>
    </section>
  );
}
