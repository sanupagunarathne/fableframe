import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { BookRecord } from '@shared/book.ts';
import type { MergedBook, SearchResponse } from '@shared/providers.ts';
import { searchBooks } from '../api.ts';
import { ModeSwitch } from '../components/ModeSwitch.tsx';
import { db, deleteBook, type ProgressRow } from '../db/db.ts';
import { Cover } from './Cover.tsx';

// PDF.js, JSZip and Tesseract are only loaded when importing or retrieving a book.
const ImportDialog = lazy(() => import('./ImportDialog.tsx').then((m) => ({ default: m.ImportDialog })));

type Tab = 'si' | 'en' | 'mine';
const TABS: { id: Tab; label: string; sub: string }[] = [
  { id: 'si', label: 'සිංහල පොත්', sub: 'Sinhala Books' },
  { id: 'en', label: 'English Books', sub: 'ඉංග්‍රීසි' },
  { id: 'mine', label: 'මගේ පොත්', sub: 'My Collection' },
];
/** Query shortcuts (they run real searches; they are not sample data). */
const SUGGEST: Record<'si' | 'en', string[]> = {
  si: ['නවකතා', 'කෙටිකතා', 'කවි', 'සන්දේශ', 'ජාතක', 'Martin Wickramasinghe', 'Sinhala novel'],
  en: ['Jane Austen', 'Sherlock Holmes', 'Tagore', 'mythology', 'adventure', 'poetry'],
};

const readableLabel = {
  'in-app': 'Read in Fableframe',
  external: 'Read on source site',
  none: 'Details only',
} as const;

async function loadShelf() {
  const books = await db.books.orderBy('addedAt').reverse().toArray();
  const progress = new Map((await db.progress.toArray()).map((p) => [p.bookId, p]));
  return { books, progress };
}

export function LibraryPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>(() => (sessionStorage.getItem('ff.libTab') as Tab) || 'si');
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<SearchResponse | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [progress, setProgress] = useState<Map<string, ProgressRow>>(new Map());
  const [importing, setImporting] = useState(false);
  const [selected, setSelected] = useState<MergedBook | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    const shelf = await loadShelf();
    setBooks(shelf.books);
    setProgress(shelf.progress);
  }, []);
  useEffect(() => {
    let alive = true;
    loadShelf().then((shelf) => {
      if (!alive) return;
      setBooks(shelf.books);
      setProgress(shelf.progress);
    });
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => sessionStorage.setItem('ff.libTab', tab), [tab]);

  async function runSearch(q: string, lang: 'si' | 'en') {
    if (!q.trim()) return;
    abortRef.current?.abort();
    const ctrl = (abortRef.current = new AbortController());
    setSearching(true);
    setError(null);
    try {
      setResult(await searchBooks(q.trim(), lang, ctrl.signal));
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally {
      if (abortRef.current === ctrl) setSearching(false);
    }
  }

  const continueReading = books
    .filter((b) => progress.has(b.id))
    .sort((a, b) => progress.get(b.id)!.updatedAt - progress.get(a.id)!.updatedAt)
    .slice(0, 8);
  const shelf =
    tab === 'mine'
      ? books
      : books.filter((b) =>
          tab === 'si' ? b.language === 'si' || b.language === 'mixed' : b.language === 'en',
        );

  return (
    <main className="library-env min-h-full pb-24">
      <header className="sticky top-0 z-20 border-b border-[#5b3a21]/15 bg-[#f4ead5]/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-6 py-3">
          <div className="font-display text-xl tracking-[0.3em] text-[#3a2414] uppercase">Fableframe</div>
          <nav className="flex gap-1" aria-label="Library sections">
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                aria-pressed={tab === t.id}
                className={`rounded-full px-4 py-1.5 text-sm transition ${tab === t.id ? 'bg-[#3a2414] text-amber-50' : 'hover:bg-[#5b3a21]/10'}`}
              >
                <span lang={t.id === 'en' ? 'en' : 'si'}>{t.label}</span>
                <span className="ml-1.5 hidden text-xs opacity-60 lg:inline">{t.sub}</span>
              </button>
            ))}
          </nav>
          <button
            onClick={() => setImporting(true)}
            className="ml-auto rounded-full border border-[#5b3a21]/30 px-4 py-1.5 text-sm hover:bg-[#5b3a21]/10"
          >
            + Import PDF / EPUB
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-6">
        {tab !== 'mine' && (
          <section className="pt-10">
            <h1
              className="font-display text-4xl text-[#2a1a0e] md:text-5xl"
              lang={tab === 'si' ? 'si' : 'en'}
            >
              {tab === 'si' ? 'සිංහල පොත් සොයන්න' : 'Find an English book'}
            </h1>
            <form
              className="mt-5 flex max-w-2xl gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                runSearch(query, tab);
              }}
            >
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  tab === 'si'
                    ? 'මාතෘකාව, කතුවරයා හෝ ISBN… (Sinhala or English letters)'
                    : 'Title, author or ISBN…'
                }
                className="min-w-0 flex-1 rounded-full border border-[#5b3a21]/25 bg-white/70 px-5 py-3 text-base shadow-inner outline-none focus:border-[#8a5a2e]"
                aria-label="Search books"
              />
              <button
                className="rounded-full bg-[#3a2414] px-6 text-amber-50 hover:bg-[#5b3a21]"
                disabled={searching}
              >
                {searching ? '…' : 'Search'}
              </button>
            </form>
            <div className="mt-3 flex flex-wrap gap-2">
              {SUGGEST[tab].map((s) => (
                <button
                  key={s}
                  onClick={() => {
                    setQuery(s);
                    runSearch(s, tab);
                  }}
                  className="rounded-full bg-[#5b3a21]/8 px-3 py-1 text-sm text-[#5b3a21] hover:bg-[#5b3a21]/15"
                >
                  {s}
                </button>
              ))}
            </div>
          </section>
        )}

        {tab !== 'mine' && continueReading.length > 0 && !result && (
          <Shelf
            title="Continue reading · දිගටම කියවන්න"
            books={continueReading}
            progress={progress}
            onOpen={(b) => navigate(`/library/read/${encodeURIComponent(b.id)}`)}
          />
        )}

        {error && <p className="mt-6 rounded-lg bg-red-100 p-3 text-sm text-red-900">{error}</p>}
        {result && tab !== 'mine' && (
          <section className="mt-10">
            <div className="mb-4 flex flex-wrap items-baseline gap-x-4 gap-y-2">
              <h2 className="font-display text-2xl">Results for “{result.query}”</h2>
              <button className="text-sm underline opacity-70" onClick={() => setResult(null)}>
                clear
              </button>
              <div className="flex w-full flex-wrap gap-2 text-xs">
                {result.providers.map((p) => (
                  <span
                    key={p.provider}
                    title={p.error}
                    className={`rounded-full px-2.5 py-1 ${p.ok ? 'bg-emerald-800/10 text-emerald-900' : 'bg-red-800/10 text-red-900'}`}
                  >
                    {p.name}: {p.ok ? p.count : `unavailable — ${p.error}`}
                    {p.cached ? ' (cached)' : ''}
                  </span>
                ))}
              </div>
            </div>
            {result.results.length === 0 ? (
              <p className="text-[#5b3a21]/80">No books found in the connected sources.</p>
            ) : (
              <div className="grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                {result.results.map((m) => (
                  <button
                    key={m.key + m.primary.providerItemId}
                    className="group text-left"
                    onClick={() => setSelected(m)}
                  >
                    <Cover
                      cover={m.primary.coverUrl}
                      title={m.primary.title}
                      author={m.primary.authors[0]}
                      className="transition group-hover:-translate-y-1 group-hover:shadow-xl"
                    />
                    <div
                      className="mt-2 line-clamp-2 text-sm font-medium"
                      lang={m.primary.language === 'si' ? 'si' : undefined}
                    >
                      {m.primary.title}
                    </div>
                    <div className="line-clamp-1 text-xs text-[#5b3a21]/80">
                      {m.primary.authors.join(', ') || 'Unknown author'}
                    </div>
                    <div
                      className={`mt-1 text-[11px] ${m.sources.some((s) => s.readable === 'in-app') ? 'text-emerald-800' : 'text-[#5b3a21]/60'}`}
                    >
                      {readableLabel[m.primary.readable]} ·{' '}
                      {m.sources.length > 1 ? `${m.sources.length} sources` : m.primary.attribution}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {(tab === 'mine' || !result) && (
          <Shelf
            title={
              tab === 'mine'
                ? 'My collection · මගේ පොත්'
                : tab === 'si'
                  ? 'On your shelf · ඔබේ රාක්කය'
                  : 'On your shelf'
            }
            books={shelf}
            progress={progress}
            onOpen={(b) => navigate(`/library/read/${encodeURIComponent(b.id)}`)}
            onDelete={
              tab === 'mine'
                ? async (b) => {
                    if (confirm(`Remove “${b.title}” and its reading progress from this computer?`)) {
                      await deleteBook(b.id);
                      refresh();
                    }
                  }
                : undefined
            }
            empty={
              tab === 'mine' ? 'No books yet. Import a PDF or EPUB, or open one from search.' : undefined
            }
          />
        )}
      </div>

      {selected && <BookDetail book={selected} onClose={() => setSelected(null)} />}
      {importing && (
        <Suspense fallback={null}>
          <ImportDialog onClose={() => setImporting(false)} />
        </Suspense>
      )}
      <ModeSwitch mode="library" />
    </main>
  );
}

function Shelf({
  title,
  books,
  progress,
  onOpen,
  onDelete,
  empty,
}: {
  title: string;
  books: BookRecord[];
  progress: Map<string, ProgressRow>;
  onOpen: (b: BookRecord) => void;
  onDelete?: (b: BookRecord) => void;
  empty?: string;
}) {
  if (!books.length && !empty) return null;
  return (
    <section className="mt-12">
      <h2 className="mb-4 font-display text-2xl">{title}</h2>
      {!books.length ? (
        <p className="text-[#5b3a21]/80">{empty}</p>
      ) : (
        <div className="grid grid-cols-2 gap-x-5 gap-y-8 rounded-xl border-b-[10px] border-[#6b4423] pb-4 shadow-[0_14px_0_-6px_#3a2414] sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {books.map((b) => {
            const p = progress.get(b.id);
            return (
              <div key={b.id} className="group relative">
                <button className="w-full text-left" onClick={() => onOpen(b)}>
                  <Cover
                    cover={b.cover}
                    title={b.title}
                    author={b.authors[0]}
                    className="transition group-hover:-translate-y-1 group-hover:shadow-xl"
                  />
                  <div
                    className="mt-2 line-clamp-2 text-sm font-medium"
                    lang={b.language === 'si' ? 'si' : undefined}
                  >
                    {b.title}
                  </div>
                  <div className="line-clamp-1 text-xs text-[#5b3a21]/80">{b.authors.join(', ')}</div>
                  {p && (
                    <div className="mt-1.5 h-1 overflow-hidden rounded bg-[#5b3a21]/15">
                      <div
                        className="h-full bg-[#8a5a2e]"
                        style={{ width: `${Math.max(2, p.percent * 100)}%` }}
                      />
                    </div>
                  )}
                </button>
                {onDelete && (
                  <button
                    onClick={() => onDelete(b)}
                    className="absolute top-1 right-1 hidden rounded-full bg-black/60 px-2 text-xs text-white group-hover:block"
                    aria-label={`Remove ${b.title}`}
                  >
                    ✕
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function BookDetail({ book, onClose }: { book: MergedBook; onClose: () => void }) {
  const navigate = useNavigate();
  const [state, setState] = useState<{ busy: boolean; msg?: string; error?: string }>({ busy: false });
  const readable = book.sources.find((s) => s.readable === 'in-app');
  const p = book.primary;

  async function read() {
    if (!readable) return;
    setState({ busy: true, msg: 'Retrieving…' });
    try {
      const { retrieveRemoteBook } = await import('../processing/importer.ts');
      const record = await retrieveRemoteBook(readable, (_p, msg) => setState({ busy: true, msg }));
      navigate(`/library/read/${encodeURIComponent(record.id)}`);
    } catch (err) {
      setState({ busy: false, error: (err as Error).message });
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-40 flex justify-end bg-black/30"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <aside className="h-full w-full max-w-md overflow-auto bg-[#f7efdd] p-6 shadow-2xl">
        <button onClick={onClose} className="float-right text-2xl" aria-label="Close">
          ×
        </button>
        <div className="w-36">
          <Cover cover={p.coverUrl} title={p.title} author={p.authors[0]} />
        </div>
        <h2 className="mt-4 font-display text-2xl" lang={p.language === 'si' ? 'si' : undefined}>
          {p.title}
        </h2>
        <p className="text-sm text-[#5b3a21]">{p.authors.join(', ') || 'Unknown author'}</p>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 text-sm">
          {p.year && (
            <>
              <dt className="opacity-70">Published</dt>
              <dd>{p.year}</dd>
            </>
          )}
          {p.isbns?.[0] && (
            <>
              <dt className="opacity-70">ISBN</dt>
              <dd>{p.isbns.join(', ')}</dd>
            </>
          )}
          <dt className="opacity-70">Language</dt>
          <dd>{p.language === 'si' ? 'සිංහල' : p.language === 'en' ? 'English' : p.language}</dd>
        </dl>
        {p.description && <p className="mt-4 text-sm leading-relaxed">{p.description}</p>}
        {p.subjects?.length ? <p className="mt-3 text-xs opacity-70">{p.subjects.join(' · ')}</p> : null}

        <div className="mt-6 grid gap-2">
          {readable ? (
            <button
              disabled={state.busy}
              onClick={read}
              className="rounded-full bg-[#3a2414] px-5 py-2.5 text-amber-50 hover:bg-[#5b3a21] disabled:opacity-60"
            >
              {state.busy ? state.msg : 'Open in the reader'}
            </button>
          ) : (
            <p className="rounded-lg bg-[#5b3a21]/10 p-3 text-sm">
              No copy that Fableframe can retrieve was found. You can read or borrow it on the source site
              where available.
            </p>
          )}
          {state.error && <p className="rounded-lg bg-red-100 p-3 text-sm text-red-900">{state.error}</p>}
        </div>

        <h3 className="mt-6 mb-2 text-sm font-semibold">Sources</h3>
        <ul className="grid gap-2 text-sm">
          {book.sources.map((s) => (
            <li key={s.provider + s.providerItemId} className="rounded-lg bg-white/50 p-3">
              <div className="font-medium">{s.attribution ?? s.provider}</div>
              <div className="text-xs opacity-75">
                {readableLabel[s.readable]}
                {s.license ? ` · ${s.license}` : ''}
              </div>
              {s.externalUrl && (
                <a
                  href={s.externalUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="text-xs text-[#8a5a2e] underline"
                >
                  Open original page ↗
                </a>
              )}
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
