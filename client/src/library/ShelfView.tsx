import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { BookRecord } from '@shared/book.ts';
import { db } from '../db/db.ts';
import { BookCard, BookGrid } from './BookCard.tsx';
import {
  currentlyReading,
  entryFromBook,
  FINISHED_AT,
  isSinhala,
  readPath,
  useLibraryData,
  type LibraryData,
} from './data.ts';
import { ListRowCard } from './Home.tsx';
import { useLibraryUi } from './ui.ts';

const SHELVES = {
  reading: { si: 'දැන් කියවන', en: 'Continue Reading', empty: 'Books you start reading appear here.' },
  favorite: { si: 'ප්‍රියතම', en: 'Favorites', empty: 'Tap the heart on any book to keep it here.' },
  want: {
    si: 'කියවීමට',
    en: 'Want to Read',
    empty: 'Use “Want to read” in a book’s details to plan your next books.',
  },
  finished: { si: 'කියවා අවසන්', en: 'Finished', empty: 'Books you finish appear here.' },
  imported: { si: 'මගේ පොත්', en: 'My Book Collection', empty: 'PDF and EPUB files you import appear here.' },
  recent: { si: 'අලුතින් එක් කළ', en: 'Recently Added', empty: 'No books on this computer yet.' },
  bookmarks: { si: 'පිටු සලකුණු', en: 'Bookmarks', empty: 'Bookmarks you add in the reader appear here.' },
} as const;
type ShelfId = keyof typeof SHELVES;

type LangFilter = 'all' | 'si' | 'en';

export function ShelfView() {
  const { list = '' } = useParams();
  const data = useLibraryData();
  const [lang, setLang] = useState<LangFilter>('all');
  const shelf = SHELVES[list as ShelfId];
  if (!shelf) return <p className="pt-10">Unknown shelf.</p>;
  const keep = (l: string) => lang === 'all' || (lang === 'si' ? isSinhala(l) : l === 'en');

  return (
    <div className="pt-8">
      <h1 className="font-display text-3xl text-[#2a1a0e] md:text-4xl">
        <span lang="si">{shelf.si}</span> <span className="text-xl text-[#5b3a21]/60">· {shelf.en}</span>
      </h1>
      {list !== 'bookmarks' && (
        <div
          role="group"
          aria-label="Language"
          className="mt-4 flex w-fit rounded-full bg-[#5b3a21]/8 p-0.5 text-sm"
        >
          {(['all', 'si', 'en'] as const).map((l) => (
            <button
              key={l}
              aria-pressed={lang === l}
              onClick={() => setLang(l)}
              className={`rounded-full px-3 py-1 ${lang === l ? 'bg-[#3a2414] text-amber-50' : 'hover:bg-[#5b3a21]/10'}`}
            >
              {l === 'all' ? 'All · සියල්ල' : l === 'si' ? 'සිංහල' : 'English'}
            </button>
          ))}
        </div>
      )}
      <div className="mt-8">
        {!data ? null : list === 'bookmarks' ? (
          <Bookmarks data={data} empty={shelf.empty} />
        ) : (
          <Shelf id={list as ShelfId} data={data} keep={keep} empty={shelf.empty} />
        )}
      </div>
    </div>
  );
}

function Shelf({
  id,
  data,
  keep,
  empty,
}: {
  id: ShelfId;
  data: LibraryData;
  keep: (lang: string) => boolean;
  empty: string;
}) {
  const navigate = useNavigate();
  const { openDetail, openImport } = useLibraryUi();

  if (id === 'favorite' || id === 'want' || id === 'finished') {
    let rows = data.rows.filter((r) => r.list === id);
    if (id === 'finished') {
      // Books read to the end count as finished even without marking them.
      const auto = data.books
        .filter(
          (b) => (data.progress.get(b.id)?.percent ?? 0) >= FINISHED_AT && !rows.some((r) => r.key === b.id),
        )
        .map((b) => ({
          ...entryFromBook(b),
          list: 'finished' as const,
          addedAt: data.progress.get(b.id)!.updatedAt,
        }));
      rows = [...rows, ...auto].sort((a, b) => b.addedAt - a.addedAt);
    }
    rows = rows.filter((r) => keep(r.language));
    if (!rows.length) return <p className="text-[#5b3a21]/80">{empty}</p>;
    return (
      <BookGrid shelf>
        {rows.map((r) => (
          <ListRowCard key={r.key} row={r} data={data} />
        ))}
      </BookGrid>
    );
  }

  const books: BookRecord[] = (
    id === 'reading'
      ? currentlyReading(data)
      : id === 'imported'
        ? data.books.filter((b) => !b.origin)
        : data.books
  ).filter((b) => keep(b.language));

  if (!books.length)
    return (
      <p className="text-[#5b3a21]/80">
        {empty}{' '}
        {id === 'imported' && (
          <button className="underline" onClick={openImport}>
            Import a PDF or EPUB
          </button>
        )}
      </p>
    );
  return (
    <BookGrid shelf>
      {books.map((b) => (
        <BookCard
          key={b.id}
          entry={entryFromBook(b)}
          lists={data.lists.get(b.id)}
          percent={data.progress.get(b.id)?.percent}
          badge={
            id === 'recent'
              ? { text: b.origin ? (b.origin.attribution ?? b.origin.provider) : 'Imported', tone: 'muted' }
              : undefined
          }
          onOpen={() => navigate(readPath(b.id))}
          onInfo={() => openDetail({ kind: 'local', bookId: b.id })}
        />
      ))}
    </BookGrid>
  );
}

function Bookmarks({ data, empty }: { data: LibraryData; empty: string }) {
  const marks = useLiveQuery(() => db.bookmarks.orderBy('id').reverse().toArray(), []);
  if (!marks) return null;
  const byBook = new Map<string, typeof marks>();
  for (const m of marks) {
    if (!data.booksById.has(m.bookId)) continue;
    if (!byBook.has(m.bookId)) byBook.set(m.bookId, []);
    byBook.get(m.bookId)!.push(m);
  }
  if (!byBook.size) return <p className="text-[#5b3a21]/80">{empty}</p>;
  return (
    <div className="grid max-w-3xl gap-6">
      {[...byBook].map(([bookId, list]) => {
        const book = data.booksById.get(bookId)!;
        return (
          <section key={bookId}>
            <h2 className="font-display text-xl" lang={book.language === 'si' ? 'si' : undefined}>
              {book.title}
            </h2>
            <ul className="mt-2 grid gap-1.5">
              {list.map((m) => (
                <li key={m.id}>
                  <Link
                    to={`${readPath(bookId)}?at=${m.location.chapter}.${m.location.block}.${m.location.offset}`}
                    className="flex gap-3 rounded-lg bg-white/40 px-3 py-2 text-sm hover:bg-white/70"
                  >
                    <span className="text-[#8a5a2e]">❧</span>
                    <span className="min-w-0 flex-1 truncate">{m.label}</span>
                    <span className="shrink-0 text-xs opacity-60">
                      {book.chapterTitles[m.location.chapter] ?? `Chapter ${m.location.chapter + 1}`}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
