import { Navigate, useSearchParams } from 'react-router-dom';
import { isFilterOnly, parseCinemaQuery } from '@shared/intent.ts';
import { cinemaApi } from './api.ts';
import { Results } from './BrowseView.tsx';

export function CinemaSearch() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q')?.trim() ?? '';
  const type = (['movie', 'tv'].includes(params.get('type') ?? '') ? params.get('type') : 'multi') as
    'multi' | 'movie' | 'tv';
  // "sinhala drama movies from the 90s": open the catalogue with those filters instead of a title search.
  const intent = parseCinemaQuery(q);
  if (q && !params.get('plain') && isFilterOnly(intent)) {
    const p = new URLSearchParams({ asked: q });
    if (intent.langs.length) p.set('langs', intent.langs.join(','));
    if (intent.genres.length) p.set('genres', intent.genres.join(','));
    if (intent.sort) p.set('sort', intent.sort);
    if (intent.from) p.set('from', String(intent.from));
    if (intent.to) p.set('to', String(intent.to));
    return <Navigate replace to={`/cinema/${intent.type === 'tv' ? 'tv' : 'movies'}?${p}`} />;
  }
  return (
    <div className="px-4 pt-6 md:px-10">
      <h1 className="text-3xl font-bold tracking-tight">{q ? `“${q}”` : 'Search'}</h1>
      <div role="group" aria-label="Type" className="mt-4 flex gap-2">
        {(
          [
            ['multi', 'All'],
            ['movie', 'Movies'],
            ['tv', 'Series'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            aria-pressed={type === id}
            onClick={() => {
              const p = new URLSearchParams(params);
              p.set('type', id);
              setParams(p, { replace: true });
            }}
            className={`rounded-full px-3 py-1 text-sm ring-1 ${type === id ? 'bg-white text-black ring-white' : 'ring-white/15 hover:bg-white/10'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="mt-8">
        {q ? (
          <Results key={`${q}|${type}`} load={(page) => cinemaApi.search(q, type, page)} />
        ) : (
          <p className="text-white/60">Type a title in the search box above.</p>
        )}
      </div>
    </div>
  );
}
