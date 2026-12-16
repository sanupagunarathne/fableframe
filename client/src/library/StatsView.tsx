import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { ActivityChart, StatTile, type ChartTheme } from '../components/ActivityChart.tsx';
import { formatDuration, lastDays, streak, totals } from '../components/stats.ts';
import { db } from '../db/db.ts';
import { isFinished, isSinhala, readPath, useLibraryData } from './data.ts';
import { textLang } from './ui.ts';

const THEME: ChartTheme = {
  bar: '#9c4f1c',
  text: '#1b140e',
  muted: '#6b5440',
  grid: 'rgb(91 58 33 / 0.14)',
  tooltipBg: '#fffaf0',
};

/** Reading statistics, from the time logged while the reader is in use. */
export function LibraryStatsView() {
  const rows = useLiveQuery(() => db.activity.where('kind').equals('read').toArray(), []);
  const data = useLibraryData();
  if (!rows || !data) return null;

  const days = lastDays(rows, 30);
  const week = days.slice(-7).reduce((a, d) => a + d.seconds, 0);
  const month = days.reduce((a, d) => a + d.seconds, 0);
  const all = rows.reduce((a, r) => a + r.seconds, 0);
  const finished = data.books.filter((b) => isFinished(data, b.id)).length;
  const started = data.books.filter((b) => data.progress.has(b.id)).length;
  const si = rows.filter((r) => isSinhala(r.language ?? '')).reduce((a, r) => a + r.seconds, 0);
  const top = totals(rows, (r) => r.key).slice(0, 6);

  return (
    <div className="pt-8">
      <h1 className="font-display text-3xl text-[#2a1a0e] md:text-4xl">Reading statistics</h1>
      <p className="mt-1 text-sm text-[#5b3a21]/80">
        Time is counted while a book is open and you are turning pages. Everything stays on this computer.
      </p>
      <div className="mt-6 grid grid-cols-2 gap-3 text-[#2a1a0e] sm:grid-cols-3 xl:grid-cols-6">
        <StatTile label="This week" value={formatDuration(week)} />
        <StatTile label="Last 30 days" value={formatDuration(month)} />
        <StatTile label="Reading streak" value={`${streak(rows)} day${streak(rows) === 1 ? '' : 's'}`} />
        <StatTile label="All time" value={formatDuration(all)} />
        <StatTile label="Books finished" value={String(finished)} note={`${started} started`} />
        <StatTile
          label="In Sinhala"
          value={all ? `${Math.round((si / all) * 100)}%` : '—'}
          note={all ? `${formatDuration(si)} of ${formatDuration(all)}` : undefined}
        />
      </div>

      <section className="mt-10 max-w-4xl">
        <h2 className="font-display text-2xl text-[#2a1a0e]">Time read per day</h2>
        <p className="mb-3 text-xs text-[#5b3a21]/70">Last 30 days</p>
        {month ? (
          <ActivityChart days={days} theme={THEME} label="Minutes read per day over the last 30 days" />
        ) : (
          <p className="text-sm text-[#5b3a21]/80">No reading time in the last 30 days yet.</p>
        )}
      </section>

      {top.length > 0 && (
        <section className="mt-10 max-w-2xl">
          <h2 className="font-display text-2xl text-[#2a1a0e]">Most read</h2>
          <ol className="mt-3 divide-y divide-[#5b3a21]/10">
            {top.map((t) => (
              <li key={t.key} className="flex items-baseline gap-3 py-2">
                {data.booksById.has(t.key) ? (
                  <Link
                    to={readPath(t.key)}
                    className="min-w-0 flex-1 truncate hover:underline"
                    lang={textLang(t.row.title)}
                  >
                    {t.row.title}
                  </Link>
                ) : (
                  <span className="min-w-0 flex-1 truncate" lang={textLang(t.row.title)}>
                    {t.row.title}
                  </span>
                )}
                <span className="text-sm text-[#5b3a21]/80 tabular-nums">{formatDuration(t.seconds)}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
