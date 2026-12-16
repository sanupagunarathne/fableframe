import Dexie, { type EntityTable, type Table } from 'dexie';
import type { Block, BookRecord, Chapter, ReadingLocation } from '@shared/book.ts';
import type { MediaSummary, MediaType } from '@shared/cinema.ts';
import type { MergedBook } from '@shared/providers.ts';

/**
 * Local persistence in IndexedDB (via Dexie). No database server.
 * Large data (chapters, images, original files) lives here; small settings
 * live in localStorage (see settings.ts).
 */
export interface ChapterRow {
  bookId: string;
  index: number;
  chapter: Chapter;
}
export interface AssetRow {
  key: string;
  blob: Blob;
}
export interface OriginalFileRow {
  bookId: string;
  name: string;
  blob: Blob;
}
export interface ProgressRow {
  bookId: string;
  location: ReadingLocation;
  /** 0..1, approximate (block based). */
  percent: number;
  updatedAt: number;
}
export interface BookmarkRow {
  id?: number;
  bookId: string;
  location: ReadingLocation;
  label: string;
  createdAt: number;
}
export interface OcrCacheRow {
  fileHash: string;
  page: number;
  lang: string;
  blocks: Block[];
  confidence: number;
}

/** Personal lists. "Currently reading", "Imported" and "Recently added" are derived, not stored. */
export type ListId = 'favorite' | 'want' | 'finished' | 'wattpad';

/**
 * One book in one personal list. Books that are not downloaded are kept as a
 * lightweight snapshot of their search result (no content), so the list works
 * without retrieving anything.
 */
export interface CollectionRow {
  list: ListId;
  /** Local book id, or "<provider>:<item id>" for a remote book (same as its id once retrieved). */
  key: string;
  title: string;
  authors: string[];
  language: string;
  cover?: string;
  /** Search result snapshot for books that are not stored locally. */
  remote?: MergedBook;
  /** Original page for link-only entries (Wattpad). */
  url?: string;
  note?: string;
  addedAt: number;
}

/** Playback position of a movie ("movie:ID") or an episode ("tv:ID:S:E"). */
export interface WatchProgressRow {
  key: string;
  /** "movie:ID" or "tv:ID": groups the episodes of a series. */
  mediaKey: string;
  type: MediaType;
  tmdbId: number;
  season?: number;
  episode?: number;
  episodeTitle?: string;
  title: string;
  poster?: string;
  backdrop?: string;
  /** Seconds. */
  position: number;
  duration: number;
  finished: boolean;
  /** Provider id of the source that was playing, e.g. "internetarchive" or "local". */
  source: string;
  updatedAt: number;
}

export type CinemaListId = 'watchlist' | 'favorite';
export interface CinemaListRow {
  list: CinemaListId;
  /** "movie:ID" or "tv:ID". */
  key: string;
  item: MediaSummary;
  addedAt: number;
}

/**
 * A video file on this computer chosen for a movie or episode. Only a file
 * handle is stored (where the browser supports it), never the video itself.
 */
export interface MediaFileRow {
  key: string;
  name: string;
  handle?: FileSystemFileHandle;
  subtitleName?: string;
  /** Converted WebVTT text of a subtitle file chosen with the video (small). */
  subtitleVtt?: string;
  updatedAt: number;
}

/** Time spent reading or watching, per local day and item (for statistics). */
export type ActivityKind = 'read' | 'watch';
export interface ActivityRow {
  /** Local date, YYYY-MM-DD. */
  day: string;
  kind: ActivityKind;
  /** Book id, or media key ("movie:653"). */
  key: string;
  seconds: number;
  title: string;
  language?: string;
  /** Series episode label, when watching a series. */
  detail?: string;
}

export const db = new Dexie('fableframe') as Dexie & {
  books: EntityTable<BookRecord, 'id'>;
  chapters: EntityTable<ChapterRow, 'bookId'>;
  assets: EntityTable<AssetRow, 'key'>;
  files: EntityTable<OriginalFileRow, 'bookId'>;
  progress: EntityTable<ProgressRow, 'bookId'>;
  bookmarks: EntityTable<BookmarkRow, 'id'>;
  ocrCache: EntityTable<OcrCacheRow, 'fileHash'>;
  collections: Table<CollectionRow, [ListId, string]>;
  watchProgress: EntityTable<WatchProgressRow, 'key'>;
  cinemaLists: Table<CinemaListRow, [CinemaListId, string]>;
  mediaFiles: EntityTable<MediaFileRow, 'key'>;
  activity: Table<ActivityRow, [string, ActivityKind, string]>;
};

db.version(1).stores({
  books: 'id, addedAt, lastOpenedAt, language',
  chapters: '[bookId+index], bookId',
  assets: 'key',
  files: 'bookId',
  progress: 'bookId, updatedAt',
  bookmarks: '++id, bookId',
  ocrCache: '[fileHash+page+lang], fileHash',
});
db.version(2).stores({ collections: '[list+key], list, key, addedAt' });
db.version(3).stores({
  watchProgress: 'key, mediaKey, updatedAt',
  cinemaLists: '[list+key], list, key, addedAt',
  mediaFiles: 'key',
});

db.version(4).stores({ activity: '[day+kind+key], day, kind' });

export const localDay = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Adds time to today's row for this item. */
export async function logActivity(
  kind: ActivityKind,
  key: string,
  seconds: number,
  meta: Omit<ActivityRow, 'day' | 'kind' | 'key' | 'seconds'>,
) {
  if (!(seconds > 0)) return;
  const day = localDay();
  await db.transaction('rw', db.activity, async () => {
    const row = await db.activity.get([day, kind, key]);
    await db.activity.put({ ...meta, ...row, day, kind, key, seconds: (row?.seconds ?? 0) + seconds });
  });
}

export async function loadChapter(bookId: string, index: number): Promise<Chapter> {
  const row = await db.chapters.get([bookId, index] as unknown as string);
  if (!row) throw new Error(`Chapter ${index} missing for ${bookId}`);
  return row.chapter;
}

/** Saves a fully processed book atomically. */
export async function saveBook(
  record: BookRecord,
  chapters: Chapter[],
  assets: AssetRow[],
  original?: { name: string; blob: Blob },
) {
  await db.transaction('rw', [db.books, db.chapters, db.assets, db.files], async () => {
    await db.chapters.where('bookId').equals(record.id).delete();
    await db.books.put(record);
    await db.chapters.bulkPut(chapters.map((chapter, index) => ({ bookId: record.id, index, chapter })));
    if (assets.length) await db.assets.bulkPut(assets);
    if (original) await db.files.put({ bookId: record.id, ...original });
  });
}

export async function deleteBook(bookId: string) {
  await db.transaction(
    'rw',
    [db.books, db.chapters, db.assets, db.files, db.progress, db.bookmarks],
    async () => {
      await db.books.delete(bookId);
      await db.chapters.where('bookId').equals(bookId).delete();
      await db.assets
        .where('key')
        .startsWith(bookId + '/')
        .delete();
      await db.files.delete(bookId);
      await db.progress.delete(bookId);
      await db.bookmarks.where('bookId').equals(bookId).delete();
    },
  );
  // Lists keep remote books by the same key: keep the entry, but only as a
  // remote snapshot if one exists; otherwise the entry would point to nothing.
  await db.collections
    .where('key')
    .equals(bookId)
    .filter((row) => !row.remote)
    .delete();
}
