import Dexie, { type EntityTable } from 'dexie';
import type { Block, BookRecord, Chapter, ReadingLocation } from '@shared/book.ts';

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

export const db = new Dexie('fableframe') as Dexie & {
  books: EntityTable<BookRecord, 'id'>;
  chapters: EntityTable<ChapterRow, 'bookId'>;
  assets: EntityTable<AssetRow, 'key'>;
  files: EntityTable<OriginalFileRow, 'bookId'>;
  progress: EntityTable<ProgressRow, 'bookId'>;
  bookmarks: EntityTable<BookmarkRow, 'id'>;
  ocrCache: EntityTable<OcrCacheRow, 'fileHash'>;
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
}
