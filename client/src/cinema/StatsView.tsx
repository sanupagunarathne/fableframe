import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { languageName } from '@shared/cinema.ts';
import { ActivityChart, StatTile, type ChartTheme } from '../components/ActivityChart.tsx';
import { formatDuration, lastDays, streak, totals } from '../components/stats.ts';
import { db } from '../db/db.ts';
import { titlePath, useCinemaData } from './data.ts';

const THEME: ChartTheme = {
  bar: '#e5493a',
  text: '#ece7df',
  muted: 'rgb(236 231 223 / 0.6)',
  grid: 'rgb(255 255 255 / 0.1)',
  tooltipBg: '#1d1f2b',
};

/** Watching statistics, from the time logged while the player is playing. */
export function CinemaStatsView() {
  const rows = useLiveQuery(() => db.activity.where('kind').equals('watch').toArray(), []);
  const data = useCinemaData();
  if (!rows || !data) return null;

  const days = lastDays(rows, 30);
  const week = days.slice(-7).reduce((a, d) => a + d.seconds, 0);
  const month = days.reduce((a, d) => a + d.seconds, 0);
  const all = rows.reduce((a, r) => a + r.seconds, 0);
  const finished = [...data.progress].filter((p) => p.finished);
  const films = new Set(finished.filter((p) => p.type === 'movie').map((p) => p.mediaKey)).size;
  const episodes = finished.filter((p) => p.type === 'tv').length;
  const langs = totals(rows, (r) => r.language).slice(0, 5);
  const top = totals(rows, (r) => r.key).slice(0, 6);

  return (
    <div className="px-4 pt-6 md:px-10">
      <h1 className="text-3xl font-bold tracking-tight">Watching statistics</h1>
      <p className="mt-1 text-sm text-white/60">
        Time is counted while a video plays in this tab. Everything stays on this computer.
      </p>
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatTile label="This week" value={formatDuration(week)} />
        <StatTile label="Last 30 days" value={formatDuration(month)} />
        <StatTile label="Watching streak" value={`${streak(rows)} day${streak(rows) === 1 ? '' : 's'}`} />
        <StatTile label="All time" value={formatDuration(all)} />
        <StatTile label="Films watched" value={String(films)} />
        <StatTile label="Episodes watched" value={String(episodes)} />
      </div>

      <section className="mt-10 max-w-4xl">
        <h2 className="text-lg font-semibold tracking-tight md:text-xl">Time watched per day</h2>
        <p className="mb-3 text-xs text-white/50">Last 30 days</p>
        {month ? (
          <ActivityChart days={days} theme={THEME} label="Minutes watched per day over the last 30 days" />
        ) : (
          <p className="text-sm text-white/60">Nothing watched in the last 30 days yet.</p>
        )}
      </section>

      <div className="mt-10 grid max-w-4xl gap-10 md:grid-cols-2">
        {top.length > 0 && (
          <section>
            <h2 className="text-lg font-semibold tracking-tight">Most watched</h2>
            <ol className="mt-3 divide-y divide-white/10">
              {top.map((t) => {
                const [type, id] = t.key.split(':');
                return (
                  <li key={t.key} className="flex items-baseline gap-3 py-2">
                    <Link
                      to={titlePath(type!, Number(id))}
                      className="min-w-0 flex-1 truncate hover:underline"
                    >
                      {t.row.title}
                    </Link>
                    <span className="text-sm text-white/60 tabular-nums">{formatDuration(t.seconds)}</span>
                  </li>
                );
              })}
            </ol>
          </section>
        )}
        {langs.length > 0 && (
          <section>
            <h2 className="text-lg font-semibold tracking-tight">By language</h2>
            <ol className="mt-3 divide-y divide-white/10">
              {langs.map((l) => (
                <li key={l.key} className="flex items-baseline gap-3 py-2">
                  <span className="flex-1">{languageName(l.key)}</span>
                  <span className="text-sm text-white/60 tabular-nums">
                    {formatDuration(l.seconds)} · {Math.round((l.seconds / all) * 100)}%
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </div>
  );
}
