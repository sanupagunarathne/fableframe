import { useSearchParams } from 'react-router-dom';
import { cinemaApi } from './api.ts';
import { Results } from './BrowseView.tsx';

export function CinemaSearch() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q')?.trim() ?? '';
  const type = (['movie', 'tv'].includes(params.get('type') ?? '') ? params.get('type') : 'multi') as
    'multi' | 'movie' | 'tv';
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
