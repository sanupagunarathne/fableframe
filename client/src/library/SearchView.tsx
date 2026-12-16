import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { categoryById, CATEGORIES } from '@shared/categories.ts';
import type { SearchField, SearchResponse } from '@shared/providers.ts';
import { parseBookQuery } from '@shared/intent.ts';
import { browseCategory, searchBooks } from '../api.ts';
import { BookCard, BookGrid } from './BookCard.tsx';
import { entryFromRemote, remoteKey, useLibraryData } from './data.ts';
import { readableLabel, sourceName, useLibraryUi } from './ui.ts';

const FIELDS: { id: SearchField; en: string }[] = [
  { id: 'any', en: 'Anything' },
  { id: 'title', en: 'Title' },
  { id: 'author', en: 'Author' },
  { id: 'subject', en: 'Subject' },
  { id: 'isbn', en: 'ISBN' },
];
const LANGS = [
  { id: 'si', label: 'Sinhala' },
  { id: 'en', label: 'English' },
  { id: 'all', label: 'All' },
] as const;

type Lang = (typeof LANGS)[number]['id'];
type State = { key: string; data?: SearchResponse; error?: string };

/** Search results (/library/search?q=…) and category pages (/library/category/:id). */
export function SearchView() {
  const { id: categoryId } = useParams();
  const category = categoryId ? categoryById(categoryId) : undefined;
  const [params, setParams] = useSearchParams();
  const q = params.get('q')?.trim() ?? '';
  const lang = (LANGS.some((l) => l.id === params.get('lang')) ? params.get('lang') : 'si') as Lang;
  const askedBy = (FIELDS.some((f) => f.id === params.get('by')) ? params.get('by') : 'any') as SearchField;
  // "novels by Martin Wickramasinghe" → an author search for "Martin Wickramasinghe".
  const understood = askedBy === 'any' ? parseBookQuery(q) : { q };
  const query = understood.q || q;
  const by: SearchField = understood.by ?? askedBy;
  const [attempt, setAttempt] = useState(0);
  const requestKey = (category ? `cat:${category.id}` : `q:${query}:${lang}:${by}`) + `#${attempt}`;

  const [state, setState] = useState<State>({ key: '' });
  const [readableOnly, setReadableOnly] = useState(false);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const data = useLibraryData();
  const { openDetail } = useLibraryUi();

  useEffect(() => {
    if (!category && !q) return;
    const ctrl = new AbortController();
    const request = category ? browseCategory(category.id) : searchBooks(query, lang, by);
    request.then(
      (res) => !ctrl.signal.aborted && setState({ key: requestKey, data: res }),
      (err: Error) => !ctrl.signal.aborted && setState({ key: requestKey, error: err.message }),
    );
    return () => ctrl.abort();
  }, [category, q, query, lang, by, requestKey]);

  const current = state.key === requestKey ? state : undefined;
  const loading = (category || q) && !current;
  const results = useMemo(
    () =>
      (current?.data?.results ?? []).filter((m) => {
        const sources = m.sources.filter((s) => !hidden.has(s.provider));
        return sources.length > 0 && (!readableOnly || sources.some((s) => s.readable === 'in-app'));
      }),
    [current, hidden, readableOnly],
  );

  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    next.set(k, v);
    setParams(next);
  };

  if (categoryId && !category) return <p className="pt-10">Unknown category.</p>;

  return (
    <div className="pt-8">
      {category ? (
        <header>
          <div className="text-xs tracking-wider text-[#5b3a21]/70 uppercase">
            {category.lang === 'si' ? 'Sinhala Books · Category' : 'English Books · Category'}
          </div>
          <h1 className="font-display text-3xl text-[#2a1a0e] md:text-4xl">{category.en}</h1>
          <p className="mt-1 text-sm text-[#5b3a21]/80">Searched live in the connected sources.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {CATEGORIES.filter((c) => c.lang === category.lang && c.id !== category.id).map((c) => (
              <Link
                key={c.id}
                to={`/library/category/${c.id}`}
                className="rounded-full bg-[#5b3a21]/8 px-3 py-1 text-sm text-[#5b3a21] hover:bg-[#5b3a21]/15"
              >
                {c.en}
              </Link>
            ))}
          </div>
        </header>
      ) : (
        <header>
          <h1 className="font-display text-3xl text-[#2a1a0e] md:text-4xl">{q ? <>“{q}”</> : 'Search'}</h1>
          <SearchForm q={q} lang={lang} by={askedBy} onSubmit={(next) => setParams(next)} />
          {understood.by && (
            <p className="mt-2 text-xs text-[#5b3a21]/75">
              Searching by {understood.by} for “{query}”.
            </p>
          )}
          {current?.data?.variants?.length ? (
            <p className="mt-2 text-xs text-[#5b3a21]/75">
              Also searched as {current.data.variants.map((v) => `“${v}”`).join(' and ')} — catalogues often
              list Sinhala books in English letters.
            </p>
          ) : null}
        </header>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        {!category && (
          <Segmented
            label="Language"
            value={lang}
            options={LANGS.map((l) => ({ id: l.id, label: l.label }))}
            onChange={(v) => setParam('lang', v)}
          />
        )}
        <label className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={readableOnly}
            onChange={(e) => setReadableOnly(e.target.checked)}
            className="accent-[#3a2414]"
          />
          Only books I can read here
        </label>
      </div>

      {current?.data && (
        <div className="mt-3 flex flex-wrap gap-2 text-xs" aria-label="Sources">
          {current.data.providers.map((p) => {
            const off = hidden.has(p.provider);
            return (
              <button
                key={p.provider}
                title={p.error ?? (off ? 'Show results from this source' : 'Hide results from this source')}
                aria-pressed={!off}
                onClick={() =>
                  setHidden((h) => {
                    const n = new Set(h);
                    if (off) n.delete(p.provider);
                    else n.add(p.provider);
                    return n;
                  })
                }
                className={`rounded-full px-2.5 py-1 transition ${
                  off
                    ? 'bg-[#5b3a21]/5 text-[#5b3a21]/40 line-through'
                    : p.ok
                      ? 'bg-emerald-800/10 text-emerald-900'
                      : 'bg-red-800/10 text-red-900'
                }`}
              >
                {p.name}: {p.ok ? p.count : 'unavailable'}
                {p.ok && p.error ? ' (cached)' : ''}
              </button>
            );
          })}
        </div>
      )}

      <section className="mt-8">
        {loading ? (
          <p className="animate-pulse text-[#5b3a21]/80">Searching the libraries…</p>
        ) : current?.error ? (
          <div role="alert" className="max-w-xl rounded-lg bg-red-100 p-4 text-sm text-red-900">
            <p>
              {navigator.onLine
                ? 'The book sources could not be searched. The Fableframe server may have stopped; check that it is running, then try again.'
                : 'You seem to be offline. Searching needs the internet; your imported books can still be read.'}
            </p>
            <p className="mt-1 text-xs opacity-70">Details: {current.error}</p>
            <button
              onClick={() => setAttempt((a) => a + 1)}
              className="mt-3 rounded-full border border-red-900/30 px-4 py-1.5 hover:bg-red-200"
            >
              Try again
            </button>
          </div>
        ) : !category && !q ? null : results.length === 0 ? (
          <div className="max-w-xl text-[#5b3a21]/85">
            <p>No books found in the connected sources.</p>
            {current?.data?.providers.some((p) => !p.ok) && (
              <p className="mt-2 text-sm">Some sources were unavailable; try again later.</p>
            )}
            {askedBy !== 'any' && !category && (
              <button className="mt-2 text-sm underline" onClick={() => setParam('by', 'any')}>
                Search everything instead of only “{FIELDS.find((f) => f.id === by)?.en}”
              </button>
            )}
          </div>
        ) : (
          <>
            <p className="mb-4 text-sm text-[#5b3a21]/75">
              {results.length} {results.length === 1 ? 'book' : 'books'}
            </p>
            <BookGrid>
              {results.map((m) => {
                const readable = m.sources.some((s) => s.readable === 'in-app');
                const status = readable ? 'in-app' : m.primary.readable;
                const key = remoteKey(m);
                return (
                  <BookCard
                    key={m.key + m.primary.providerItemId}
                    entry={entryFromRemote(m)}
                    lists={data?.lists.get(key)}
                    percent={data?.progress.get(key)?.percent}
                    onOpen={() => openDetail({ kind: 'remote', book: m })}
                    badge={{
                      text:
                        readableLabel[status] +
                        (m.sources.length > 1
                          ? ` · ${m.sources.length} sources`
                          : ` · ${sourceName(m.primary.provider)}`),
                      tone: readable ? 'good' : 'muted',
                    }}
                  />
                );
              })}
            </BookGrid>
          </>
        )}
      </section>
    </div>
  );
}

export function SearchForm({
  q,
  lang,
  by,
  onSubmit,
}: {
  q: string;
  lang: Lang;
  by: SearchField;
  onSubmit: (params: URLSearchParams) => void;
}) {
  const [text, setText] = useState(q);
  const [field, setField] = useState(by);
  // Follow the URL when it changes (header search, back button).
  const [seen, setSeen] = useState({ q, by });
  if (seen.q !== q || seen.by !== by) {
    setSeen({ q, by });
    setText(q);
    setField(by);
  }
  return (
    <form
      role="search"
      className="mt-4 flex max-w-2xl flex-wrap gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) onSubmit(new URLSearchParams({ q: text.trim(), lang, by: field }));
      }}
    >
      <select
        value={field}
        onChange={(e) => setField(e.target.value as SearchField)}
        aria-label="Search by"
        className="w-full rounded-full border border-[#5b3a21]/25 bg-white/70 px-3 py-2 text-sm sm:w-auto sm:py-0"
      >
        {FIELDS.map((f) => (
          <option key={f.id} value={f.id}>
            {f.en}
          </option>
        ))}
      </select>
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={
          lang === 'en' ? 'Title, author or ISBN…' : 'Title, author or ISBN, in Sinhala or English letters…'
        }
        className="min-w-[10rem] flex-1 rounded-full border border-[#5b3a21]/25 bg-white/70 px-5 py-2.5 text-base shadow-inner outline-none focus:border-[#8a5a2e]"
        aria-label="Search books"
      />
      <button className="rounded-full bg-[#3a2414] px-6 text-amber-50 hover:bg-[#5b3a21]">Search</button>
    </form>
  );
}

function Segmented({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { id: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex rounded-full bg-[#5b3a21]/8 p-0.5">
      {options.map((o) => (
        <button
          key={o.id}
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          className={`rounded-full px-3 py-1 ${value === o.id ? 'bg-[#3a2414] text-amber-50' : 'hover:bg-[#5b3a21]/10'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
