import type { ActivityRow } from '../db/db.ts';
import { localDay } from '../db/db.ts';

export const formatDuration = (sec: number) => {
  if (sec > 0 && sec < 30) return 'under a minute';
  const min = Math.round(sec / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return `${h} h${min % 60 ? ` ${min % 60} min` : ''}`;
};

/** Seconds per day for the last `n` days, oldest first. */
export function lastDays(rows: ActivityRow[], n: number, now = new Date()) {
  const per = new Map<string, number>();
  for (const r of rows) per.set(r.day, (per.get(r.day) ?? 0) + r.seconds);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(now);
    d.setDate(d.getDate() - (n - 1 - i));
    const day = localDay(d);
    return { day, seconds: per.get(day) ?? 0 };
  });
}

/** Consecutive days with activity, ending today (or yesterday, if today has none yet). */
export function streak(rows: ActivityRow[], now = new Date()) {
  const days = new Set(rows.filter((r) => r.seconds >= 60).map((r) => r.day));
  const d = new Date(now);
  if (!days.has(localDay(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days.has(localDay(d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

export function totals(rows: ActivityRow[], by: (r: ActivityRow) => string | undefined) {
  const m = new Map<string, { seconds: number; row: ActivityRow }>();
  for (const r of rows) {
    const k = by(r);
    if (!k) continue;
    const cur = m.get(k);
    if (cur) cur.seconds += r.seconds;
    else m.set(k, { seconds: r.seconds, row: r });
  }
  return [...m.entries()].map(([k, v]) => ({ key: k, ...v })).sort((a, b) => b.seconds - a.seconds);
}
