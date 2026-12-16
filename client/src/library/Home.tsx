import { Link, useNavigate } from 'react-router-dom';
import { CATEGORIES, SINHALA_AUTHORS } from '@shared/categories.ts';
import { BookCard, BookGrid } from './BookCard.tsx';
import {
  currentlyReading,
  entryFromBook,
  isSinhala,
  readPath,
  useLibraryData,
  type LibraryData,
} from './data.ts';
import { SearchForm } from './SearchView.tsx';
import { useLibraryUi } from './ui.ts';

/** English shortcuts run real searches; they are not sample data. */
const EN_SHORTCUTS = [
  'Jane Austen',
  'Rabindranath Tagore',
  'Charles Dickens',
  'Sherlock Holmes',
  'mythology',
];

/** Library home: /library (Sinhala, the default) and /library/en. */
export function Home({ lang }: { lang: 'si' | 'en' }) {
  const navigate = useNavigate();
  const data = useLibraryData();
  const si = lang === 'si';
  const matches = (l: string) => (si ? isSinhala(l) : l === 'en');

  return (
    <div className="pt-8">
      <h1 className="font-display text-4xl text-[#2a1a0e] md:text-5xl" lang={si ? 'si' : 'en'}>
        {si ? 'සිංහල පොත්' : 'English Books'}
      </h1>
      <p className="mt-1 text-[#5b3a21]/80">
        {si
          ? 'සිංහල නවකතා, කෙටිකතා, කාව්‍ය සහ තවත් බොහෝ දේ — Sinhala books from open libraries and your own collection.'
          : 'Classics and more from open libraries, plus the books you import.'}
      </p>
      <SearchForm q="" lang={lang} by="any" onSubmit={(params) => navigate(`/library/search?${params}`)} />

      {data && <ContinueReading data={data} lang={lang} />}

      <Section title={si ? 'ප්‍රවර්ග · Categories' : 'Categories · ප්‍රවර්ග'}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {CATEGORIES.filter((c) => c.lang === lang).map((c, i) => (
            <Link
              key={c.id}
              to={`/library/category/${c.id}`}
              className="group relative overflow-hidden rounded-lg border border-[#5b3a21]/15 bg-gradient-to-br from-[#fbf4e4] to-[#efe0c0] p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <span
                aria-hidden
                className="absolute inset-y-0 left-0 w-1.5"
                style={{
                  background: ['#6b4423', '#2f4a3a', '#6a2a24', '#2a4560', '#5a4a1f', '#3b2f5a'][i % 6],
                }}
              />
              <div className="font-display text-lg leading-tight" lang="si">
                {c.si}
              </div>
              <div className="text-xs text-[#5b3a21]/70">{c.en}</div>
            </Link>
          ))}
        </div>
      </Section>

      {si ? (
        <Section title="කතුවරුන් · Authors" more={{ to: '/library/authors', label: 'All authors' }}>
          <div className="flex flex-wrap gap-2">
            {SINHALA_AUTHORS.slice(0, 8).map((a) => (
              <Link
                key={a.en}
                to={`/library/search?${new URLSearchParams({ q: a.en, lang: 'all', by: 'author' })}`}
                className="rounded-full border border-[#5b3a21]/20 bg-white/40 px-3 py-1.5 text-sm hover:bg-[#5b3a21]/10"
              >
                <span lang="si">{a.si}</span>
                <span className="ml-1.5 text-xs opacity-60">{a.en}</span>
              </Link>
            ))}
          </div>
        </Section>
      ) : (
        <Section title="Try · උත්සාහ කරන්න">
          <div className="flex flex-wrap gap-2">
            {EN_SHORTCUTS.map((s) => (
              <Link
                key={s}
                to={`/library/search?${new URLSearchParams({ q: s, lang: 'en', by: 'any' })}`}
                className="rounded-full bg-[#5b3a21]/8 px-3 py-1 text-sm text-[#5b3a21] hover:bg-[#5b3a21]/15"
              >
                {s}
              </Link>
            ))}
          </div>
        </Section>
      )}

      {data && (
        <>
          <ListShelf
            data={data}
            title={si ? 'ප්‍රියතම · Favorites' : 'Favorites'}
            list="favorite"
            filter={matches}
            more="/library/shelf/favorite"
          />
          <ListShelf
            data={data}
            title={si ? 'කියවීමට · Want to read' : 'Want to read'}
            list="want"
            filter={matches}
            more="/library/shelf/want"
          />
          <RecentShelf data={data} filter={matches} si={si} />
        </>
      )}

      <Section title={si ? 'Wattpad කතා' : 'Wattpad stories'}>
        <Link
          to="/library/wattpad"
          className="block max-w-2xl rounded-lg border border-[#5b3a21]/15 bg-white/40 p-4 text-sm hover:bg-white/60"
        >
          Keep a reading list of Wattpad stories and open them on Wattpad.{' '}
          <span className="text-[#5b3a21]/70">
            (Wattpad’s terms do not allow other apps to copy stories, so they are not shown in the reader.)
          </span>
        </Link>
      </Section>
    </div>
  );
}

export function Section({
  title,
  more,
  children,
}: {
  title: string;
  more?: { to: string; label: string };
  children: React.ReactNode;
}) {
  return (
    <section className="mt-12">
      <div className="mb-4 flex items-baseline gap-4">
        <h2 className="font-display text-2xl">{title}</h2>
        {more && (
          <Link to={more.to} className="text-sm text-[#8a5a2e] underline underline-offset-2">
            {more.label} →
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

function ContinueReading({ data, lang }: { data: LibraryData; lang: 'si' | 'en' }) {
  const navigate = useNavigate();
  const { openDetail } = useLibraryUi();
  const reading = currentlyReading(data);
  if (!reading.length) return null;
  // Books in this page's language first, then the rest.
  const ordered = [
    ...reading.filter((b) => (lang === 'si' ? isSinhala(b.language) : b.language === 'en')),
    ...reading.filter((b) => !(lang === 'si' ? isSinhala(b.language) : b.language === 'en')),
  ].slice(0, 6);
  return (
    <Section
      title={lang === 'si' ? 'දිගටම කියවන්න · Continue reading' : 'Continue reading'}
      more={reading.length > 6 ? { to: '/library/shelf/reading', label: 'All' } : undefined}
    >
      <BookGrid shelf>
        {ordered.map((b) => (
          <BookCard
            key={b.id}
            entry={entryFromBook(b)}
            lists={data.lists.get(b.id)}
            percent={data.progress.get(b.id)?.percent}
            onOpen={() => navigate(readPath(b.id))}
            onInfo={() => openDetail({ kind: 'local', bookId: b.id })}
          />
        ))}
      </BookGrid>
    </Section>
  );
}

function ListShelf({
  data,
  title,
  list,
  filter,
  more,
}: {
  data: LibraryData;
  title: string;
  list: 'favorite' | 'want';
  filter: (lang: string) => boolean;
  more: string;
}) {
  const rows = data.rows.filter((r) => r.list === list && filter(r.language));
  if (!rows.length) return null;
  return (
    <Section title={title} more={rows.length > 6 ? { to: more, label: 'All' } : undefined}>
      <BookGrid shelf>
        {rows.slice(0, 6).map((r) => (
          <ListRowCard key={r.key} row={r} data={data} />
        ))}
      </BookGrid>
    </Section>
  );
}

/** A book in a personal list: opens the reader if it is on this computer, else its details. */
export function ListRowCard({ row, data }: { row: import('../db/db.ts').CollectionRow; data: LibraryData }) {
  const navigate = useNavigate();
  const { openDetail } = useLibraryUi();
  const local = data.booksById.get(row.key);
  const entry = local ? entryFromBook(local) : row;
  return (
    <BookCard
      entry={entry}
      lists={data.lists.get(row.key)}
      percent={data.progress.get(row.key)?.percent}
      badge={
        row.url
          ? { text: 'Opens on Wattpad', tone: 'muted' }
          : local
            ? { text: 'On this computer', tone: 'good' }
            : undefined
      }
      onOpen={() => {
        if (local) navigate(readPath(local.id));
        else if (row.remote) openDetail({ kind: 'remote', book: row.remote });
        else if (row.url) window.open(row.url, '_blank', 'noopener,noreferrer');
      }}
      onInfo={local ? () => openDetail({ kind: 'local', bookId: local.id }) : undefined}
    />
  );
}

function RecentShelf({
  data,
  filter,
  si,
}: {
  data: LibraryData;
  filter: (l: string) => boolean;
  si: boolean;
}) {
  const navigate = useNavigate();
  const { openDetail, openImport } = useLibraryUi();
  const books = data.books.filter((b) => filter(b.language)).slice(0, 6);
  return (
    <Section
      title={si ? 'අලුතින් එක් කළ · Recently added' : 'Recently added'}
      more={books.length ? { to: '/library/shelf/recent', label: 'All' } : undefined}
    >
      {books.length ? (
        <BookGrid shelf>
          {books.map((b) => (
            <BookCard
              key={b.id}
              entry={entryFromBook(b)}
              lists={data.lists.get(b.id)}
              percent={data.progress.get(b.id)?.percent}
              onOpen={() => navigate(readPath(b.id))}
              onInfo={() => openDetail({ kind: 'local', bookId: b.id })}
            />
          ))}
        </BookGrid>
      ) : (
        <p className="max-w-xl text-[#5b3a21]/80">
          {si ? 'තවම පොත් නැත. ' : 'No books yet. '}
          <button className="underline" onClick={openImport}>
            Import a PDF or EPUB
          </button>{' '}
          or open a book from the search results.
        </p>
      )}
    </Section>
  );
}
