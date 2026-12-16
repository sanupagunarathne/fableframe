import { useLiveQuery } from 'dexie-react-hooks';
import { mediaKey, type MediaSummary } from '@shared/cinema.ts';
import { db, type CinemaListId, type CinemaListRow, type WatchProgressRow } from '../db/db.ts';

/** A title counts as watched within the last 3% or the last 2 minutes (end credits). */
export function isFinished(position: number, duration: number) {
  return duration > 0 && (position / duration > 0.97 || duration - position < 120);
}

export interface CinemaData {
  progress: WatchProgressRow[];
  lists: CinemaListRow[];
  inList: (list: CinemaListId, key: string) => boolean;
  /** Most recent unfinished item per movie/series. */
  continueWatching: WatchProgressRow[];
  /** Latest progress row per movie/series. */
  latestByMedia: Map<string, WatchProgressRow>;
}

export function useCinemaData(): CinemaData | undefined {
  return useLiveQuery(async () => {
    const [progress, lists] = await Promise.all([
      db.watchProgress.orderBy('updatedAt').reverse().toArray(),
      db.cinemaLists.orderBy('addedAt').reverse().toArray(),
    ]);
    const latestByMedia = new Map<string, WatchProgressRow>();
    for (const p of progress) if (!latestByMedia.has(p.mediaKey)) latestByMedia.set(p.mediaKey, p);
    const set = new Set(lists.map((l) => `${l.list}|${l.key}`));
    return {
      progress,
      lists,
      inList: (list, key) => set.has(`${list}|${key}`),
      continueWatching: [...latestByMedia.values()].filter((p) => !p.finished && p.position > 30),
      latestByMedia,
    };
  }, []);
}

export async function toggleCinemaList(list: CinemaListId, item: MediaSummary, on: boolean) {
  const key = mediaKey(item.type, item.id);
  // Keep a small snapshot (no long text) so lists work offline.
  const snapshot: MediaSummary = { ...item, overview: item.overview?.slice(0, 300) };
  if (on) await db.cinemaLists.put({ list, key, item: snapshot, addedAt: Date.now() });
  else await db.cinemaLists.delete([list, key]);
}

export const formatTime = (s: number) => {
  if (!Number.isFinite(s) || s < 0) s = 0;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  return h
    ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
    : `${m}:${String(sec).padStart(2, '0')}`;
};

export const year = (date?: string) => date?.slice(0, 4);
export const titlePath = (type: string, id: number) => `/cinema/${type}/${id}`;
export const watchPath = (type: string, id: number, season?: number, episode?: number) =>
  `/cinema/watch/${type}/${id}${season !== undefined ? `?s=${season}&e=${episode}` : ''}`;

/**
 * Your history and lists as "type:id:role" seeds for recommendations, strongest
 * first. Stable order so the request (and its cache) does not change needlessly.
 */
export function seedsOf(d: CinemaData): string {
  const roles = new Map<string, string>();
  const rank = { favorite: 4, finished: 3, watching: 2, watchlist: 1 } as const;
  const put = (key: string, role: keyof typeof rank) => {
    const cur = roles.get(key) as keyof typeof rank | undefined;
    if (!cur || rank[role] > rank[cur]) roles.set(key, role);
  };
  for (const p of d.latestByMedia.values()) put(p.mediaKey, p.finished ? 'finished' : 'watching');
  for (const l of d.lists) put(l.key, l.list === 'favorite' ? 'favorite' : 'watchlist');
  return [...roles.entries()]
    .sort(
      (a, b) => rank[b[1] as keyof typeof rank] - rank[a[1] as keyof typeof rank] || a[0].localeCompare(b[0]),
    )
    .slice(0, 40)
    .map(([k, r]) => `${k}:${r}`)
    .join(',');
}
