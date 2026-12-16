import { useLiveQuery } from 'dexie-react-hooks';
import type { BookRecord } from '@shared/book.ts';
import type { BookSummary, MergedBook } from '@shared/providers.ts';
import { db, type CollectionRow, type ListId, type ProgressRow } from '../db/db.ts';

/** A book is treated as finished once the reader reaches its last pages. */
export const FINISHED_AT = 0.98;

/** The source Fableframe would read from: the first one readable in the app, else the best match. */
export function readSource(m: MergedBook): BookSummary {
  return m.sources.find((s) => s.readable === 'in-app') ?? m.primary;
}

/**
 * Key used in personal lists. For a remote book it equals the local book id the
 * book gets once it is retrieved, so the two stay connected.
 */
export const remoteKey = (m: MergedBook) => {
  const s = readSource(m);
  return `${s.provider}:${s.providerItemId}`;
};

export interface LibraryData {
  books: BookRecord[];
  booksById: Map<string, BookRecord>;
  progress: Map<string, ProgressRow>;
  rows: CollectionRow[];
  /** key → lists it is in */
  lists: Map<string, Set<ListId>>;
  bookmarkCounts: Map<string, number>;
}

/** Everything the library views need, kept up to date by Dexie live queries. */
export function useLibraryData(): LibraryData | undefined {
  return useLiveQuery(async () => {
    const [books, progress, rows, bookmarks] = await Promise.all([
      db.books.orderBy('addedAt').reverse().toArray(),
      db.progress.toArray(),
      db.collections.orderBy('addedAt').reverse().toArray(),
      db.bookmarks.toArray(),
    ]);
    const lists = new Map<string, Set<ListId>>();
    for (const r of rows) {
      if (!lists.has(r.key)) lists.set(r.key, new Set());
      lists.get(r.key)!.add(r.list);
    }
    const bookmarkCounts = new Map<string, number>();
    for (const b of bookmarks) bookmarkCounts.set(b.bookId, (bookmarkCounts.get(b.bookId) ?? 0) + 1);
    return {
      books,
      booksById: new Map(books.map((b) => [b.id, b])),
      progress: new Map(progress.map((p) => [p.bookId, p])),
      rows,
      lists,
      bookmarkCounts,
    };
  }, []);
}

export type ListEntry = Omit<CollectionRow, 'list' | 'addedAt'>;

export function entryFromRemote(m: MergedBook): ListEntry {
  return {
    key: remoteKey(m),
    title: m.primary.title,
    authors: m.primary.authors,
    language: m.primary.language,
    cover: m.primary.coverUrl,
    remote: m,
  };
}

export function entryFromBook(b: BookRecord): ListEntry {
  return { key: b.id, title: b.title, authors: b.authors, language: b.language, cover: b.cover };
}

export async function setInList(list: ListId, entry: ListEntry, on: boolean) {
  if (on) await db.collections.put({ ...entry, list, addedAt: Date.now() });
  else await db.collections.delete([list, entry.key]);
}

/** Books with progress that are not finished, most recent first. */
export function currentlyReading(d: LibraryData): BookRecord[] {
  return d.books
    .filter((b) => {
      const p = d.progress.get(b.id);
      return p && p.percent < FINISHED_AT && !d.lists.get(b.id)?.has('finished');
    })
    .sort((a, b) => d.progress.get(b.id)!.updatedAt - d.progress.get(a.id)!.updatedAt);
}

export function isFinished(d: LibraryData, key: string) {
  const p = d.progress.get(key);
  return d.lists.get(key)?.has('finished') || (p !== undefined && p.percent >= FINISHED_AT);
}

/** True for Sinhala or mixed-language books. */
export const isSinhala = (lang: string) => lang === 'si' || lang === 'mixed';

export const readPath = (bookId: string) => `/library/read/${encodeURIComponent(bookId)}`;
